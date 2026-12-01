-- W5: funções de leitura para as telas Pátio agora e Movimentações.
-- As duas são SECURITY INVOKER: rodam com as permissões do dono logado,
-- então o RLS continua filtrando (outro dono recebe lista vazia).

-- ---------------------------------------------------------------------------
-- Pátio agora: entradas sem saída correspondente (mesmo terminal e ticket).
-- ---------------------------------------------------------------------------
create or replace function public.patio_agora(p_estabelecimento uuid)
returns table (
  id           text,
  ticket       bigint,
  placa        text,
  tipo_veiculo text,
  entrada_em   timestamptz,
  terminal_id  uuid,
  terminal     text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.id, e.ticket, e.placa, e.tipo_veiculo, e.entrada_em, e.terminal_id,
         coalesce(t.apelido, t.serial)
    from public.entradas e
    join public.terminais t on t.id = e.terminal_id
   where e.estabelecimento_id = p_estabelecimento
     and not exists (select 1 from public.saidas s
                      where s.terminal_id = e.terminal_id and s.ticket = e.ticket)
   order by e.entrada_em, e.ticket;
$$;

comment on function public.patio_agora(uuid) is
  'Veículos no pátio agora (entradas sem saída), do mais antigo para o mais novo. Respeita o RLS.';

-- ---------------------------------------------------------------------------
-- Movimentações: uma linha por ticket (entrada + saída, se houver).
--   Período: entra se a ENTRADA ou a SAÍDA aconteceu entre os dias (São Paulo).
--   p_placa:  trecho da placa (sem traço; maiúsculas ou minúsculas)
--   p_ticket: número exato do ticket
--   p_situacao: null (todas), 'DEBITO', 'CREDITO', 'PIX', 'SEM_COBRANCA',
--               'ESTORNADA', 'CONFIRMADA_GERENTE' ou 'NO_PATIO'
--   total: quantas linhas existem com esses filtros (para a paginação)
-- ---------------------------------------------------------------------------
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
     ('DEBITO', 'CREDITO', 'PIX', 'SEM_COBRANCA', 'ESTORNADA', 'CONFIRMADA_GERENTE', 'NO_PATIO') then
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
          or (p_situacao in ('DEBITO', 'CREDITO', 'PIX', 'SEM_COBRANCA') and s.forma = p_situacao)
          or (p_situacao = 'ESTORNADA' and s.estornada_em is not null)
          or (p_situacao = 'CONFIRMADA_GERENTE' and s.confirmado_gerente)
          or (p_situacao = 'NO_PATIO' and s.id is null))
   order by coalesce(s.saida_em, e.entrada_em) desc, e.ticket desc
   limit greatest(1, least(coalesce(p_limite, 50), 1000))
   offset greatest(0, coalesce(p_deslocamento, 0));
end;
$$;

comment on function public.movimentacoes(uuid, date, date, text, bigint, text, int, int) is
  'Entradas e saídas (uma linha por ticket) com filtros e paginação; dias em America/Sao_Paulo. Respeita o RLS.';

revoke all on function public.patio_agora(uuid) from public, anon;
revoke all on function public.movimentacoes(uuid, date, date, text, bigint, text, int, int) from public, anon;
grant execute on function public.patio_agora(uuid) to authenticated, service_role;
grant execute on function public.movimentacoes(uuid, date, date, text, bigint, text, int, int) to authenticated, service_role;
