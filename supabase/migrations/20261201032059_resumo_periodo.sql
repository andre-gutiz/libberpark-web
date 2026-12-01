-- W4: resumo do caixa de um período, com as MESMAS regras do ResumoCaixa do app
-- (app/src/main/java/br/com/libberpark/pos/caixa/ResumoCaixa.kt, função resumirPeriodo).
--
-- Regras copiadas do app:
--   * o dinheiro conta no dia da SAÍDA, no fuso America/Sao_Paulo;
--   * cobradas  = saídas com forma de pagamento e valor > 0;
--     pagas     = cobradas sem estorno (são o faturamento);
--     estornadas = cobradas com estorno (ficam fora do faturamento);
--   * pagamentos recebidos = saídas - sem cobrança - estornos;
--   * por forma: só as pagas, sempre com DEBITO, CREDITO e PIX (mesmo zerados);
--   * ticket médio = faturamento ÷ pagas, arredondado (meio para cima);
--   * permanência média: todas as saídas; minutos de cada uma arredondados para cima;
--   * entradas: pela hora de ENTRADA dentro do período;
--   * hora de maior movimento: a primeira hora com mais entradas;
--   * no pátio agora: entradas sem saída (não depende do período);
--   * confirmados pelo gerente: pagas com confirmado_gerente (já estão no faturamento);
--   * inclui simulados: alguma cobrada com id_transacao começando por "SIM-".
--
-- SECURITY INVOKER: roda com as permissões de quem chama, então o RLS continua
-- filtrando. Um dono que pedir o resumo de outro estabelecimento recebe tudo zerado.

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

  -- Meia-noite de São Paulo do primeiro dia até a meia-noite seguinte ao último dia.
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
        from unnest(array['DEBITO', 'CREDITO', 'PIX']) as f(forma)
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

comment on function public.resumo_periodo(uuid, date, date) is
  'Resumo do caixa de um período (dias em America/Sao_Paulo), com as regras do ResumoCaixa do app. Respeita o RLS.';

revoke all on function public.resumo_periodo(uuid, date, date) from public, anon;
grant execute on function public.resumo_periodo(uuid, date, date) to authenticated, service_role;
