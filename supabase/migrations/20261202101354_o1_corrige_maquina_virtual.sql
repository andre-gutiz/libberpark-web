-- O1 · correção: no estacionamento sem A960, a máquina virtual era criada dentro do WHERE
-- da mesma consulta que a procurava, e essa consulta não enxerga a linha recém-criada
-- (a entrada falhava com "id nulo"). Agora a máquina virtual é criada antes, numa linha própria.

create or replace function public.registrar_entrada_web(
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
  v_placa   text;
  v_term    public.terminais%rowtype;
  v_ticket  bigint;
  v_id      text;
  v_agora   timestamptz := now();
  v_existe  record;
  v_qtd     int;
  v_virtual uuid;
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
      v_virtual := privado.terminal_web(p_estabelecimento);
      select * into v_term from public.terminais where id = v_virtual;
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

create or replace function public.salvar_tarifas_web(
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
  v_virtual  uuid;
begin
  perform privado.exigir_acesso(p_estabelecimento);
  v_problema := privado.problema_na_tabela(p_configuracao);
  if v_problema is not null then
    raise exception 'Tabela inválida: %.', v_problema;
  end if;

  if p_terminal is null then
    v_virtual := privado.terminal_web(p_estabelecimento);
    select * into v_term from public.terminais where id = v_virtual;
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
