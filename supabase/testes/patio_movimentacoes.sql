-- Teste das funções patio_agora e movimentacoes (W5)
--
-- Como usar: cole tudo no SQL Editor do Supabase e clique em Run.
-- O resultado aparece como um ERRO de propósito: o "raise exception" no fim
-- desfaz tudo, então nenhum dado de teste fica gravado.
-- Toda linha deve começar com [ok].
--
-- Dados (horários em São Paulo):
--   t1  entrada 10/06 08:30, saída 10/06 10:00  PIX 10,00
--   t2  entrada 09/06 22:00, saída 10/06 01:00  CRÉDITO 25,00 (entrou no dia 9, saiu no 10)
--   t3  entrada 10/06 09:00, saída 10/06 11:00  DÉBITO 15,00 estornada
--   t4  entrada 10/06 09:50, saída 10/06 10:00  sem cobrança
--   t5  entrada 10/06 09:15, saída 10/06 12:00  PIX 20,00 confirmado pelo gerente
--   t6  entrada 10/06 15:00, no pátio  (placa ABC1D23)
--   t7  entrada 08/06 07:00, no pátio  (fora do período, mas está no pátio)

do $teste$
declare
  ua uuid := gen_random_uuid();
  ub uuid := gen_random_uuid();
  ea uuid; eb uuid; ta uuid;
  r text := '';
  n bigint; s text;
  dia date := '2026-06-10';
begin
  insert into auth.users (id, email, aud, role) values
    (ua, 'mov-a@exemplo.invalid', 'authenticated', 'authenticated'),
    (ub, 'mov-b@exemplo.invalid', 'authenticated', 'authenticated');
  insert into public.estabelecimentos (documento, nome_fantasia) values ('55555555000155', 'Mov A') returning id into ea;
  insert into public.estabelecimentos (documento, nome_fantasia) values ('66666666000166', 'Mov B') returning id into eb;
  insert into public.terminais (estabelecimento_id, serial, apelido, chave_hash) values (ea, 'MOV-A', 'Cancela 1', 'x') returning id into ta;
  insert into public.acessos (user_id, estabelecimento_id) values (ua, ea), (ub, eb);

  insert into public.entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em) values
    ('MOV-A-ENTRADA-1', ea, ta, 1, 'AAA0001', 'CARRO', '2026-06-10 08:30-03'),
    ('MOV-A-ENTRADA-2', ea, ta, 2, 'AAA0002', 'CARRO', '2026-06-09 22:00-03'),
    ('MOV-A-ENTRADA-3', ea, ta, 3, 'AAA0003', 'MOTO',  '2026-06-10 09:00-03'),
    ('MOV-A-ENTRADA-4', ea, ta, 4, 'AAA0004', 'CARRO', '2026-06-10 09:50-03'),
    ('MOV-A-ENTRADA-5', ea, ta, 5, 'AAA0005', 'UTILITARIO', '2026-06-10 09:15-03'),
    ('MOV-A-ENTRADA-6', ea, ta, 6, 'ABC1D23', 'CARRO', '2026-06-10 15:00-03'),
    ('MOV-A-ENTRADA-7', ea, ta, 7, 'AAA0007', 'MOTO',  '2026-06-08 07:00-03');

  insert into public.saidas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em, saida_em,
                             valor_centavos, forma, id_transacao, confirmado_gerente, estornada_em) values
    ('MOV-A-SAIDA-1', ea, ta, 1, 'AAA0001', 'CARRO', '2026-06-10 08:30-03', '2026-06-10 10:00-03', 1000, 'PIX', 'T1', false, null),
    ('MOV-A-SAIDA-2', ea, ta, 2, 'AAA0002', 'CARRO', '2026-06-09 22:00-03', '2026-06-10 01:00-03', 2500, 'CREDITO', 'T2', false, null),
    ('MOV-A-SAIDA-3', ea, ta, 3, 'AAA0003', 'MOTO',  '2026-06-10 09:00-03', '2026-06-10 11:00-03', 1500, 'DEBITO', 'T3', false, '2026-06-10 11:30-03'),
    ('MOV-A-SAIDA-4', ea, ta, 4, 'AAA0004', 'CARRO', '2026-06-10 09:50-03', '2026-06-10 10:00-03', 0, 'SEM_COBRANCA', null, false, null),
    ('MOV-A-SAIDA-5', ea, ta, 5, 'AAA0005', 'UTILITARIO', '2026-06-10 09:15-03', '2026-06-10 12:00-03', 2000, 'PIX', 'GERENTE-5', true, null);

  -- Como o dono A
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*), string_agg(ticket::text, ',' order by entrada_em) into n, s from public.patio_agora(ea);
  r := r || case when n = 2 and s = '7,6' then E'\n[ok] pátio: tickets 7 e 6, do mais antigo para o mais novo' else E'\n[FALHOU] pátio: ' || n || ' / ' || coalesce(s, '') end;
  select string_agg(terminal, ',') into s from public.patio_agora(ea);
  r := r || case when s = 'Cancela 1,Cancela 1' then E'\n[ok] pátio mostra o apelido da máquina' else E'\n[FALHOU] máquina: ' || coalesce(s, '') end;

  select max(total), count(*) into n, s from public.movimentacoes(ea, dia, dia);
  r := r || case when n = 6 then E'\n[ok] dia 10: 6 tickets (inclui o que entrou no dia 9 e saiu no 10)' else E'\n[FALHOU] dia 10: ' || coalesce(n, 0) end;
  select string_agg(ticket::text, ',') into s from public.movimentacoes(ea, dia, dia);
  r := r || case when s = '6,5,3,4,1,2' then E'\n[ok] ordem: mais recente primeiro' else E'\n[FALHOU] ordem: ' || coalesce(s, '') end;

  select max(total) into n from public.movimentacoes(ea, dia - 1, dia - 1);
  r := r || case when n = 1 then E'\n[ok] dia 9: só o ticket que entrou no dia 9' else E'\n[FALHOU] dia 9: ' || coalesce(n, 0) end;

  select max(total) into n from public.movimentacoes(ea, dia, dia, null, null, 'PIX');
  r := r || case when n = 2 then E'\n[ok] filtro PIX: 2' else E'\n[FALHOU] PIX: ' || coalesce(n, 0) end;
  select max(total) into n from public.movimentacoes(ea, dia, dia, null, null, 'ESTORNADA');
  r := r || case when n = 1 then E'\n[ok] filtro estornada: 1' else E'\n[FALHOU] estornada: ' || coalesce(n, 0) end;
  select max(total) into n from public.movimentacoes(ea, dia, dia, null, null, 'CONFIRMADA_GERENTE');
  r := r || case when n = 1 then E'\n[ok] filtro confirmada pelo gerente: 1' else E'\n[FALHOU] gerente: ' || coalesce(n, 0) end;
  select max(total) into n from public.movimentacoes(ea, dia, dia, null, null, 'SEM_COBRANCA');
  r := r || case when n = 1 then E'\n[ok] filtro sem cobrança: 1' else E'\n[FALHOU] sem cobrança: ' || coalesce(n, 0) end;
  select max(total) into n from public.movimentacoes(ea, dia, dia, null, null, 'NO_PATIO');
  r := r || case when n = 1 then E'\n[ok] filtro no pátio: 1 (no período)' else E'\n[FALHOU] no pátio: ' || coalesce(n, 0) end;

  select max(total) into n from public.movimentacoes(ea, dia, dia, 'abc-1d');
  r := r || case when n = 1 then E'\n[ok] placa com traço e minúscula acha ABC1D23' else E'\n[FALHOU] placa: ' || coalesce(n, 0) end;
  select max(total) into n from public.movimentacoes(ea, dia, dia, null, 3);
  r := r || case when n = 1 then E'\n[ok] busca por ticket 3' else E'\n[FALHOU] ticket: ' || coalesce(n, 0) end;

  select count(*), max(total) into n, s from public.movimentacoes(ea, dia, dia, null, null, null, 2, 2);
  r := r || case when n = 2 and s = '6' then E'\n[ok] paginação: 2 linhas da página 2, total 6' else E'\n[FALHOU] paginação: ' || n || ' / ' || coalesce(s, '') end;
  select string_agg(ticket::text, ',') into s from public.movimentacoes(ea, dia, dia, null, null, null, 2, 2);
  r := r || case when s = '3,4' then E'\n[ok] página 2 traz os tickets 3 e 4' else E'\n[FALHOU] página 2: ' || coalesce(s, '') end;

  begin
    perform public.movimentacoes(ea, dia, dia, null, null, 'QUALQUER');
    r := r || E'\n[FALHOU] situação inválida aceita';
  exception when others then r := r || E'\n[ok] situação inválida recusada';
  end;
  execute 'reset role';

  -- Como o dono B: nada do A
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.patio_agora(ea);
  r := r || case when n = 0 then E'\n[ok] dono B não vê o pátio do A' else E'\n[FALHOU] dono B viu o pátio do A' end;
  select count(*) into n from public.movimentacoes(ea, dia - 5, dia + 5);
  r := r || case when n = 0 then E'\n[ok] dono B não vê as movimentações do A' else E'\n[FALHOU] dono B viu movimentações do A' end;
  execute 'reset role';

  -- Sem login
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    execute 'set local role anon';
    perform public.patio_agora(ea);
    r := r || E'\n[FALHOU] anon chamou patio_agora';
  exception when insufficient_privilege then r := r || E'\n[ok] anon não pode chamar patio_agora';
  end;
  execute 'reset role';
  begin
    execute 'set local role anon';
    perform public.movimentacoes(ea, dia, dia);
    r := r || E'\n[FALHOU] anon chamou movimentacoes';
  exception when insufficient_privilege then r := r || E'\n[ok] anon não pode chamar movimentacoes';
  end;
  execute 'reset role';

  raise exception '%', r || E'\n(fim do teste: nada foi gravado)';
end
$teste$;
