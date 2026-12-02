-- O1 · Operação pelo site (docs/contrato-de-dados-painel.md, "Operação pelo site")
--
-- O que muda:
--   * formas novas: DINHEIRO, CARTAO_EXTERNO, PIX_EXTERNO (pagamento fora da A960);
--   * entradas/saídas/tarifas sabem de onde vieram (MAQUINA ou WEB) e quando a máquina
--     confirmou que recebeu o que o site fez (entregue_maquina_em);
--   * entrada pelo site usa a faixa 900001+ da própria máquina (proximo_ticket_web);
--   * estacionamento sem A960 ganha uma máquina virtual (virtual = true) só para numerar;
--   * avisos: "saída em duplicidade" e afins, para o dono conferir;
--   * três funções de escrita do site, que conferem o acesso do login.
-- O site continua sem permissão de INSERT/UPDATE nas tabelas: só estas funções gravam.

-- ---------------------------------------------------------------------------
-- 1. Colunas novas
-- ---------------------------------------------------------------------------
alter table public.entradas
  add column origem text not null default 'MAQUINA' check (origem in ('MAQUINA', 'WEB')),
  add column entregue_maquina_em timestamptz,
  add column registrado_por uuid references auth.users (id) on delete set null;

alter table public.saidas
  add column origem text not null default 'MAQUINA' check (origem in ('MAQUINA', 'WEB')),
  add column entregue_maquina_em timestamptz,
  add column registrado_por uuid references auth.users (id) on delete set null;

alter table public.saidas drop constraint saidas_forma_check;
alter table public.saidas add constraint saidas_forma_check
  check (forma in ('DEBITO', 'CREDITO', 'PIX', 'SEM_COBRANCA', 'DINHEIRO', 'CARTAO_EXTERNO', 'PIX_EXTERNO'));

alter table public.tarifas
  add column origem text not null default 'MAQUINA' check (origem in ('MAQUINA', 'WEB')),
  add column alterado_por uuid references auth.users (id) on delete set null,
  add column entregue_maquina_em timestamptz;

alter table public.terminais
  add column virtual boolean not null default false,
  add column proximo_ticket_web bigint not null default 900001 check (proximo_ticket_web >= 900001);

comment on column public.terminais.virtual is 'Máquina virtual do site (estacionamento sem A960). Não tem chave que funcione.';
comment on column public.terminais.proximo_ticket_web is 'Próximo número para entrada feita pelo site (faixa 900001+, nunca bate com a numeração da máquina).';

-- O painel pode ler as colunas novas (menos as internas de entrega)
grant select (virtual) on public.terminais to authenticated;

-- índices para achar rápido o que falta entregar à máquina
create index entradas_web_pendentes_idx on public.entradas (terminal_id) where origem = 'WEB' and entregue_maquina_em is null;
create index saidas_web_pendentes_idx   on public.saidas   (terminal_id) where origem = 'WEB' and entregue_maquina_em is null;

-- ---------------------------------------------------------------------------
-- 2. Avisos para o dono
-- ---------------------------------------------------------------------------
create table public.avisos (
  id                 bigint generated always as identity primary key,
  estabelecimento_id uuid not null references public.estabelecimentos (id) on delete cascade,
  terminal_id        uuid references public.terminais (id),
  tipo               text not null check (tipo in ('SAIDA_DUPLICADA')),
  mensagem           text not null,
  dados              jsonb not null default '{}'::jsonb,
  criado_em          timestamptz not null default now()
);
comment on table public.avisos is 'Situações para o dono conferir (ex.: site e máquina deram saída no mesmo ticket).';
alter table public.avisos enable row level security;
grant select on public.avisos to authenticated;
grant select, insert, update, delete on public.avisos to service_role;
create policy "dono le avisos do seu estabelecimento"
  on public.avisos for select to authenticated
  using (estabelecimento_id in (select privado.meus_estabelecimentos()));
create index avisos_estab_idx on public.avisos (estabelecimento_id, criado_em desc);

-- ---------------------------------------------------------------------------
-- 3. Funções auxiliares (esquema privado, fora da API)
-- ---------------------------------------------------------------------------

-- O login atual pode operar este estabelecimento? (dono ou gerente)
create function privado.exigir_acesso(p_estabelecimento uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Faça login para continuar.';
  end if;
  if not exists (select 1 from public.acessos a
                  where a.user_id = (select auth.uid())
                    and a.estabelecimento_id = p_estabelecimento
                    and a.papel in ('dono', 'gerente')) then
    raise exception 'Sem acesso a este estacionamento.';
  end if;
end
$$;

-- Placa como o app: maiúsculas, sem traço; formato antigo (ABC1234) ou Mercosul (ABC1D23)
create function privado.normalizar_placa(p_placa text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := upper(regexp_replace(coalesce(p_placa, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if v = '' then
    raise exception 'Digite a placa.';
  end if;
  if v !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then
    raise exception 'Placa inválida. Use o formato ABC1234 ou ABC1D23.';
  end if;
  return v;
end
$$;

-- Máquina virtual do site para um estacionamento sem A960 (cria na primeira vez)
create function privado.terminal_web(p_estabelecimento uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id  uuid;
  v_doc text;
begin
  select id into v_id from public.terminais where estabelecimento_id = p_estabelecimento and virtual;
  if v_id is not null then
    return v_id;
  end if;
  select documento into v_doc from public.estabelecimentos where id = p_estabelecimento;
  -- chave aleatória descartada na hora: ninguém consegue se passar por esta "máquina"
  insert into public.terminais (estabelecimento_id, serial, apelido, chave_hash, virtual, ambiente)
  values (p_estabelecimento, 'WEB-' || v_doc, 'Site', privado.hash_chave(privado.gerar_chave()), true, 'prod')
  on conflict (serial) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.terminais where serial = 'WEB-' || v_doc;
  end if;
  return v_id;
end
$$;

-- Confere uma tabela de preços no formato do app (ConfiguracaoTarifas). Devolve o problema ou null.
create function privado.problema_na_tabela(p jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  r jsonb;
  f jsonb;
  v_ultimo int;
  veiculos text[] := '{}';
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'regras') is distinct from 'array' then
    return 'tabela sem a lista de regras';
  end if;
  if jsonb_array_length(p -> 'regras') = 0 then
    return 'configure pelo menos um tipo de veículo';
  end if;
  for r in select value from jsonb_array_elements(p -> 'regras') loop
    if (r ->> 'veiculo') is null or (r ->> 'veiculo') not in ('CARRO', 'MOTO', 'UTILITARIO') then
      return 'tipo de veículo inválido';
    end if;
    if (r ->> 'veiculo') = any (veiculos) then
      return 'cada tipo de veículo pode ter só uma tabela';
    end if;
    veiculos := veiculos || (r ->> 'veiculo');
    if coalesce((r ->> 'toleranciaEntradaMin'), '0') !~ '^[0-9]{1,3}$' or (r ->> 'toleranciaEntradaMin')::int > 120 then
      return 'tolerância precisa estar entre 0 e 120 minutos';
    end if;
    v_ultimo := 0;
    for f in select value from jsonb_array_elements(coalesce(r -> 'faixas', '[]'::jsonb)) loop
      if (f ->> 'ateMin') !~ '^[0-9]{1,5}$' or (f ->> 'valorCentavos') !~ '^[0-9]{1,9}$' then
        return 'faixa com tempo ou valor inválido';
      end if;
      if (f ->> 'ateMin')::int <= v_ultimo then
        return 'as faixas precisam estar em ordem crescente de tempo';
      end if;
      v_ultimo := (f ->> 'ateMin')::int;
    end loop;
    if jsonb_typeof(r -> 'adicional') = 'object' then
      if (r -> 'adicional' ->> 'aCadaMin') !~ '^[0-9]{1,4}$' or (r -> 'adicional' ->> 'aCadaMin')::int = 0
         or (r -> 'adicional' ->> 'valorCentavos') !~ '^[0-9]{1,9}$' then
        return 'adicional inválido';
      end if;
    elsif jsonb_array_length(coalesce(r -> 'faixas', '[]'::jsonb)) = 0 then
      return 'a regra precisa de pelo menos uma faixa ou de um adicional';
    end if;
    if jsonb_typeof(r -> 'teto24hCentavos') = 'number' and (r ->> 'teto24hCentavos') !~ '^[0-9]{1,9}$' then
      return 'diária máxima inválida';
    end if;
  end loop;
  return null;
end
$$;

revoke all on function privado.exigir_acesso(uuid)       from public, anon, authenticated;
revoke all on function privado.normalizar_placa(text)    from public, anon, authenticated;
revoke all on function privado.terminal_web(uuid)        from public, anon, authenticated;
revoke all on function privado.problema_na_tabela(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Funções do site (as únicas formas de o site gravar)
-- ---------------------------------------------------------------------------

-- Entrada pelo site. Número da faixa 900001+ da máquina escolhida (ou da única A960;
-- sem A960, da máquina virtual). Placa que já está no pátio é recusada (como no app).
create function public.registrar_entrada_web(
  p_estabelecimento uuid,
  p_placa text,
  p_tipo_veiculo text,
  p_terminal uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_placa  text;
  v_term   public.terminais%rowtype;
  v_ticket bigint;
  v_id     text;
  v_agora  timestamptz := now();
  v_existe record;
  v_qtd    int;
begin
  perform privado.exigir_acesso(p_estabelecimento);
  v_placa := privado.normalizar_placa(p_placa);
  if p_tipo_veiculo is null or p_tipo_veiculo not in ('CARRO', 'MOTO', 'UTILITARIO') then
    raise exception 'Escolha o tipo de veículo.';
  end if;

  select e.ticket, coalesce(t.apelido, t.serial) as maquina into v_existe
    from public.entradas e join public.terminais t on t.id = e.terminal_id
   where e.estabelecimento_id = p_estabelecimento and e.placa = v_placa
     and not exists (select 1 from public.saidas s where s.terminal_id = e.terminal_id and s.ticket = e.ticket)
   limit 1;
  if found then
    raise exception 'A placa % já está no pátio (ticket %).', v_placa, v_existe.ticket;
  end if;

  if p_terminal is not null then
    select * into v_term from public.terminais
     where id = p_terminal and estabelecimento_id = p_estabelecimento and ativo;
    if not found then
      raise exception 'Máquina não encontrada neste estacionamento.';
    end if;
  else
    select count(*) into v_qtd from public.terminais
     where estabelecimento_id = p_estabelecimento and ativo and not virtual;
    if v_qtd > 1 then
      raise exception 'Este estacionamento tem mais de uma máquina: escolha em qual dar a entrada.';
    elsif v_qtd = 1 then
      select * into v_term from public.terminais
       where estabelecimento_id = p_estabelecimento and ativo and not virtual;
    else
      select * into v_term from public.terminais where id = privado.terminal_web(p_estabelecimento);
    end if;
  end if;

  -- trava a linha da máquina: dois cliques ao mesmo tempo nunca pegam o mesmo número
  update public.terminais set proximo_ticket_web = proximo_ticket_web + 1
   where id = v_term.id
   returning proximo_ticket_web - 1 into v_ticket;

  v_id := v_term.serial || '-ENTRADA-' || v_ticket;
  insert into public.entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em,
                               origem, registrado_por, entregue_maquina_em)
  values (v_id, p_estabelecimento, v_term.id, v_ticket, v_placa, p_tipo_veiculo, v_agora,
          'WEB', (select auth.uid()), case when v_term.virtual then v_agora end);

  return jsonb_build_object('id', v_id, 'ticket', v_ticket, 'placa', v_placa,
                            'terminal', coalesce(v_term.apelido, v_term.serial), 'entrada_em', v_agora);
end
$$;

-- Saída (baixa) pelo site de qualquer ticket no pátio, pelo id da entrada.
-- Valor calculado no site pela tabela de preços; a forma é o que a pessoa marcou.
create function public.registrar_saida_web(
  p_entrada text,
  p_forma text,
  p_valor_centavos bigint
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e       public.entradas%rowtype;
  v_term  public.terminais%rowtype;
  v_id    text;
  v_agora timestamptz := now();
begin
  select * into e from public.entradas where id = p_entrada;
  if not found then
    raise exception 'Ticket não encontrado.';
  end if;
  perform privado.exigir_acesso(e.estabelecimento_id);

  if p_forma is null or p_forma not in ('DINHEIRO', 'CARTAO_EXTERNO', 'PIX_EXTERNO', 'SEM_COBRANCA') then
    raise exception 'Escolha como foi pago.';
  end if;
  if p_valor_centavos is null or p_valor_centavos < 0 then
    raise exception 'Valor inválido.';
  end if;
  if p_forma = 'SEM_COBRANCA' and p_valor_centavos <> 0 then
    raise exception 'Saída sem cobrança precisa ter valor zero.';
  end if;
  if p_forma <> 'SEM_COBRANCA' and p_valor_centavos = 0 then
    raise exception 'Valor zero: use "Sem cobrança".';
  end if;

  select * into v_term from public.terminais where id = e.terminal_id;
  -- trava a entrada para dois cliques não darem duas saídas
  perform 1 from public.entradas where id = e.id for update;
  if exists (select 1 from public.saidas s where s.terminal_id = e.terminal_id and s.ticket = e.ticket) then
    raise exception 'Este veículo já saiu.';
  end if;

  v_id := v_term.serial || '-SAIDA-' || e.ticket;
  insert into public.saidas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em, saida_em,
                             valor_centavos, forma, id_transacao, confirmado_gerente,
                             origem, registrado_por, entregue_maquina_em)
  values (v_id, e.estabelecimento_id, e.terminal_id, e.ticket, e.placa, e.tipo_veiculo, e.entrada_em, v_agora,
          p_valor_centavos, p_forma, null, false,
          'WEB', (select auth.uid()), case when v_term.virtual then v_agora end);

  return jsonb_build_object('id', v_id, 'ticket', e.ticket, 'placa', e.placa, 'saida_em', v_agora,
                            'valor_centavos', p_valor_centavos, 'forma', p_forma);
end
$$;

-- Tabela de preços salva pelo site. Vale a alteração mais recente (site ou máquina):
-- a versão é o momento (segundos) e sempre fica maior que a anterior.
-- p_terminal nulo = estacionamento sem A960 (usa a máquina virtual).
create function public.salvar_tarifas_web(
  p_estabelecimento uuid,
  p_configuracao jsonb,
  p_terminal uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_term     public.terminais%rowtype;
  v_problema text;
  v_versao   int;
begin
  perform privado.exigir_acesso(p_estabelecimento);
  v_problema := privado.problema_na_tabela(p_configuracao);
  if v_problema is not null then
    raise exception 'Tabela inválida: %.', v_problema;
  end if;

  if p_terminal is null then
    select * into v_term from public.terminais where id = privado.terminal_web(p_estabelecimento);
  else
    select * into v_term from public.terminais where id = p_terminal and estabelecimento_id = p_estabelecimento;
    if not found then
      raise exception 'Máquina não encontrada neste estacionamento.';
    end if;
  end if;

  select greatest(extract(epoch from now())::int, coalesce(max(versao), 0) + 1) into v_versao
    from public.tarifas where terminal_id = v_term.id;

  insert into public.tarifas (terminal_id, estabelecimento_id, versao, configuracao, recebido_em,
                              origem, alterado_por, entregue_maquina_em)
  values (v_term.id, p_estabelecimento, v_versao, p_configuracao, now(),
          'WEB', (select auth.uid()), case when v_term.virtual then now() end)
  on conflict (terminal_id) do update
    set versao = excluded.versao, configuracao = excluded.configuracao, recebido_em = excluded.recebido_em,
        origem = 'WEB', alterado_por = excluded.alterado_por, entregue_maquina_em = excluded.entregue_maquina_em;

  return jsonb_build_object('versao', v_versao, 'terminal', coalesce(v_term.apelido, v_term.serial));
end
$$;

revoke all on function public.registrar_entrada_web(uuid, text, text, uuid) from public, anon;
revoke all on function public.registrar_saida_web(text, text, bigint)       from public, anon;
revoke all on function public.salvar_tarifas_web(uuid, jsonb, uuid)         from public, anon;
grant execute on function public.registrar_entrada_web(uuid, text, text, uuid) to authenticated;
grant execute on function public.registrar_saida_web(text, text, bigint)       to authenticated;
grant execute on function public.salvar_tarifas_web(uuid, jsonb, uuid)         to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Leituras do painel com as formas novas
-- ---------------------------------------------------------------------------

-- resumo_periodo: por_forma passa a trazer também as formas de fora da A960
create or replace function public.resumo_periodo(
  p_estabelecimento uuid,
  p_inicio date,
  p_fim date
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_de  timestamptz;
  v_ate timestamptz;
  v_resultado jsonb;
begin
  if p_inicio is null or p_fim is null or p_estabelecimento is null then
    raise exception 'estabelecimento, início e fim são obrigatórios';
  end if;
  if p_fim < p_inicio then
    raise exception 'O fim do período é antes do início.';
  end if;
  if p_fim - p_inicio > 366 then
    raise exception 'Período maior que um ano.';
  end if;

  v_de  := p_inicio::timestamp at time zone 'America/Sao_Paulo';
  v_ate := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo';

  with
  saidas_periodo as (
    select s.*,
           (s.forma <> 'SEM_COBRANCA' and s.valor_centavos > 0) as cobrada,
           (s.saida_em at time zone 'America/Sao_Paulo')::date   as dia
      from public.saidas s
     where s.estabelecimento_id = p_estabelecimento
       and s.saida_em >= v_de and s.saida_em < v_ate
  ),
  pagas as (
    select * from saidas_periodo where cobrada and estornada_em is null
  ),
  estornadas as (
    select * from saidas_periodo where cobrada and estornada_em is not null
  ),
  entradas_periodo as (
    select extract(hour from e.entrada_em at time zone 'America/Sao_Paulo')::int as hora
      from public.entradas e
     where e.estabelecimento_id = p_estabelecimento
       and e.entrada_em >= v_de and e.entrada_em < v_ate
  ),
  por_hora as (
    select h.hora, count(ep.hora)::int as qtd
      from generate_series(0, 23) as h(hora)
      left join entradas_periodo ep on ep.hora = h.hora
     group by h.hora
  ),
  totais as (
    select
      (select coalesce(sum(valor_centavos), 0) from pagas)::bigint        as faturamento,
      (select count(*) from pagas)::int                                    as qtd_pagas,
      (select count(*) from saidas_periodo)::int                           as saidas,
      (select count(*) from saidas_periodo where not cobrada)::int         as sem_cobranca,
      (select count(*) from estornadas)::int                               as estornos,
      (select coalesce(sum(valor_centavos), 0) from estornadas)::bigint    as estornado,
      (select count(*) from pagas where confirmado_gerente)::int           as gerente,
      (select coalesce(sum(valor_centavos), 0) from pagas where confirmado_gerente)::bigint as gerente_valor,
      (select exists (select 1 from saidas_periodo
                       where cobrada and id_transacao like 'SIM-%'))       as simulados,
      (select sum(
                ((greatest(extract(epoch from (saida_em - entrada_em)), 0) * 1000)::bigint + 59999) / 60000
              )::bigint
         from saidas_periodo)                                              as soma_minutos,
      (select count(*) from entradas_periodo)::int                         as entradas,
      (select count(*)
         from public.entradas e
        where e.estabelecimento_id = p_estabelecimento
          and not exists (select 1 from public.saidas s
                           where s.terminal_id = e.terminal_id
                             and s.ticket = e.ticket))::int                as no_patio
  )
  select jsonb_build_object(
    'inicio', p_inicio,
    'fim', p_fim,
    'faturamento_centavos', t.faturamento,
    'pagamentos_recebidos', t.saidas - t.sem_cobranca - t.estornos,
    'saidas', t.saidas,
    'saidas_sem_cobranca', t.sem_cobranca,
    'por_forma', (
      select jsonb_object_agg(f.forma, jsonb_build_object(
               'quantidade', (select count(*) from pagas p where p.forma = f.forma),
               'total_centavos', (select coalesce(sum(p.valor_centavos), 0) from pagas p where p.forma = f.forma)))
        from unnest(array['DEBITO', 'CREDITO', 'PIX', 'DINHEIRO', 'CARTAO_EXTERNO', 'PIX_EXTERNO']) as f(forma)
    ),
    'ticket_medio_centavos',
      case when t.qtd_pagas = 0 then null else (t.faturamento + t.qtd_pagas / 2) / t.qtd_pagas end,
    'permanencia_media_minutos',
      case when t.saidas = 0 then null else (t.soma_minutos + t.saidas / 2) / t.saidas end,
    'entradas', t.entradas,
    'no_patio_agora', t.no_patio,
    'entradas_por_hora', (select jsonb_agg(qtd order by hora) from por_hora),
    'hora_maior_movimento',
      case when t.entradas = 0 then null
           else (select hora from por_hora order by qtd desc, hora asc limit 1) end,
    'inclui_simulados', t.simulados,
    'estornos', t.estornos,
    'estornado_centavos', t.estornado,
    'confirmados_gerente', t.gerente,
    'confirmado_gerente_centavos', t.gerente_valor,
    'por_dia', (
      select jsonb_agg(jsonb_build_object(
               'dia', d.dia::date,
               'pagamentos', (select count(*) from pagas p where p.dia = d.dia::date),
               'total_centavos', (select coalesce(sum(p.valor_centavos), 0) from pagas p where p.dia = d.dia::date))
             order by d.dia)
        from generate_series(p_inicio, p_fim, interval '1 day') as d(dia)
    )
  )
  into v_resultado
  from totais t;

  return v_resultado;
end;
$$;

-- movimentacoes: filtro aceita as formas novas
create or replace function public.movimentacoes(
  p_estabelecimento uuid,
  p_inicio date,
  p_fim date,
  p_placa text default null,
  p_ticket bigint default null,
  p_situacao text default null,
  p_limite int default 50,
  p_deslocamento int default 0
)
returns table (
  id                 text,
  terminal           text,
  ticket             bigint,
  placa              text,
  tipo_veiculo       text,
  entrada_em         timestamptz,
  saida_em           timestamptz,
  valor_centavos     bigint,
  forma              text,
  id_transacao       text,
  confirmado_gerente boolean,
  estornada_em       timestamptz,
  total              bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_de    timestamptz;
  v_ate   timestamptz;
  v_placa text;
begin
  if p_estabelecimento is null or p_inicio is null or p_fim is null then
    raise exception 'estabelecimento, início e fim são obrigatórios';
  end if;
  if p_fim < p_inicio then
    raise exception 'O fim do período é antes do início.';
  end if;
  if p_fim - p_inicio > 366 then
    raise exception 'Período maior que um ano.';
  end if;
  if p_situacao is not null and p_situacao not in
     ('DEBITO', 'CREDITO', 'PIX', 'SEM_COBRANCA', 'DINHEIRO', 'CARTAO_EXTERNO', 'PIX_EXTERNO',
      'ESTORNADA', 'CONFIRMADA_GERENTE', 'NO_PATIO') then
    raise exception 'Situação inválida: %', p_situacao;
  end if;

  v_de    := p_inicio::timestamp at time zone 'America/Sao_Paulo';
  v_ate   := (p_fim + 1)::timestamp at time zone 'America/Sao_Paulo';
  v_placa := nullif(upper(regexp_replace(coalesce(p_placa, ''), '[^A-Za-z0-9]', '', 'g')), '');

  return query
  select e.id,
         coalesce(t.apelido, t.serial),
         e.ticket,
         coalesce(s.placa, e.placa),
         coalesce(s.tipo_veiculo, e.tipo_veiculo),
         coalesce(s.entrada_em, e.entrada_em),
         s.saida_em,
         s.valor_centavos,
         s.forma,
         s.id_transacao,
         s.confirmado_gerente,
         s.estornada_em,
         count(*) over ()
    from public.entradas e
    join public.terminais t on t.id = e.terminal_id
    left join public.saidas s on s.terminal_id = e.terminal_id and s.ticket = e.ticket
   where e.estabelecimento_id = p_estabelecimento
     and ((e.entrada_em >= v_de and e.entrada_em < v_ate)
          or (s.saida_em >= v_de and s.saida_em < v_ate))
     and (v_placa is null or coalesce(s.placa, e.placa) like '%' || v_placa || '%')
     and (p_ticket is null or e.ticket = p_ticket)
     and (p_situacao is null
          or (p_situacao in ('DEBITO', 'CREDITO', 'PIX', 'SEM_COBRANCA', 'DINHEIRO', 'CARTAO_EXTERNO', 'PIX_EXTERNO')
              and s.forma = p_situacao)
          or (p_situacao = 'ESTORNADA' and s.estornada_em is not null)
          or (p_situacao = 'CONFIRMADA_GERENTE' and s.confirmado_gerente)
          or (p_situacao = 'NO_PATIO' and s.id is null))
   order by coalesce(s.saida_em, e.entrada_em) desc, e.ticket desc
   limit greatest(1, least(coalesce(p_limite, 50), 1000))
   offset greatest(0, coalesce(p_deslocamento, 0));
end;
$$;
