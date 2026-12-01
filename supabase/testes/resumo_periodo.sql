-- Teste da função resumo_periodo (W4)
--
-- Como usar: cole tudo no SQL Editor do Supabase e clique em Run.
-- O resultado aparece como um ERRO de propósito: o "raise exception" no fim
-- desfaz tudo, então nenhum dado de teste fica gravado.
-- Toda linha deve começar com [ok].
--
-- Dia testado: 10/06/2026 em São Paulo (UTC-3). Horários abaixo em SP.
--   t1  entrada 08:30  saída 10:00  PIX      10,00
--   t2  entrada 22:00  saída 23:30  CRÉDITO  25,00  (em UTC já é dia 11: tem que contar no dia 10)
--   t3  entrada 09:00  saída 11:00  DÉBITO   15,00  estornada (fora do faturamento)
--   t4  entrada 09:50  saída 10:00  sem cobrança
--   t5  entrada 09:15  saída 12:00  PIX      20,00  confirmado pelo gerente
--   t6  entrada 11/06 00:10, saída 11/06 00:30  PIX 9,99  (dia seguinte: não conta)
--   t7  entrada 15:00, ainda no pátio

do $teste$
declare
  ua uuid := gen_random_uuid();
  ub uuid := gen_random_uuid();
  ea uuid; eb uuid; ta uuid;
  r text := '';
  j jsonb;
  dia date := '2026-06-10';
begin
  insert into auth.users (id, email, aud, role) values
    (ua, 'resumo-a@exemplo.invalid', 'authenticated', 'authenticated'),
    (ub, 'resumo-b@exemplo.invalid', 'authenticated', 'authenticated');
  insert into public.estabelecimentos (documento, nome_fantasia) values ('33333333000133', 'Resumo A') returning id into ea;
  insert into public.estabelecimentos (documento, nome_fantasia) values ('44444444000144', 'Resumo B') returning id into eb;
  insert into public.terminais (estabelecimento_id, serial, chave_hash) values (ea, 'RESUMO-A', 'x') returning id into ta;
  insert into public.acessos (user_id, estabelecimento_id) values (ua, ea), (ub, eb);

  insert into public.entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em) values
    ('RESUMO-A-ENTRADA-1', ea, ta, 1, 'AAA0001', 'CARRO', '2026-06-10 08:30-03'),
    ('RESUMO-A-ENTRADA-2', ea, ta, 2, 'AAA0002', 'CARRO', '2026-06-10 22:00-03'),
    ('RESUMO-A-ENTRADA-3', ea, ta, 3, 'AAA0003', 'MOTO',  '2026-06-10 09:00-03'),
    ('RESUMO-A-ENTRADA-4', ea, ta, 4, 'AAA0004', 'CARRO', '2026-06-10 09:50-03'),
    ('RESUMO-A-ENTRADA-5', ea, ta, 5, 'AAA0005', 'UTILITARIO', '2026-06-10 09:15-03'),
    ('RESUMO-A-ENTRADA-6', ea, ta, 6, 'AAA0006', 'CARRO', '2026-06-11 00:10-03'),
    ('RESUMO-A-ENTRADA-7', ea, ta, 7, 'AAA0007', 'CARRO', '2026-06-10 15:00-03');

  insert into public.saidas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em, saida_em,
                             valor_centavos, forma, id_transacao, confirmado_gerente, estornada_em) values
    ('RESUMO-A-SAIDA-1', ea, ta, 1, 'AAA0001', 'CARRO', '2026-06-10 08:30-03', '2026-06-10 10:00-03', 1000, 'PIX', 'T1', false, null),
    ('RESUMO-A-SAIDA-2', ea, ta, 2, 'AAA0002', 'CARRO', '2026-06-10 22:00-03', '2026-06-10 23:30-03', 2500, 'CREDITO', 'T2', false, null),
    ('RESUMO-A-SAIDA-3', ea, ta, 3, 'AAA0003', 'MOTO',  '2026-06-10 09:00-03', '2026-06-10 11:00-03', 1500, 'DEBITO', 'T3', false, '2026-06-10 11:30-03'),
    ('RESUMO-A-SAIDA-4', ea, ta, 4, 'AAA0004', 'CARRO', '2026-06-10 09:50-03', '2026-06-10 10:00-03', 0, 'SEM_COBRANCA', null, false, null),
    ('RESUMO-A-SAIDA-5', ea, ta, 5, 'AAA0005', 'UTILITARIO', '2026-06-10 09:15-03', '2026-06-10 12:00-03', 2000, 'PIX', 'GERENTE-5', true, null),
    ('RESUMO-A-SAIDA-6', ea, ta, 6, 'AAA0006', 'CARRO', '2026-06-11 00:10-03', '2026-06-11 00:30-03', 999, 'PIX', 'T6', false, null);

  -- Como o dono A (logado)
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.resumo_periodo(ea, dia, dia);
  execute 'reset role';

  r := r || case when (j->>'faturamento_centavos')::bigint = 5500 then E'\n[ok] faturamento 55,00 (sem estorno, sem dia seguinte)' else E'\n[FALHOU] faturamento: ' || (j->>'faturamento_centavos') end;
  r := r || case when (j->>'pagamentos_recebidos')::int = 3 then E'\n[ok] 3 pagamentos recebidos' else E'\n[FALHOU] pagamentos recebidos: ' || (j->>'pagamentos_recebidos') end;
  r := r || case when (j->>'saidas')::int = 5 and (j->>'saidas_sem_cobranca')::int = 1 then E'\n[ok] 5 saídas, 1 sem cobrança' else E'\n[FALHOU] saídas: ' || (j->>'saidas') || ' / sem cobrança ' || (j->>'saidas_sem_cobranca') end;
  r := r || case when (j->>'estornos')::int = 1 and (j->>'estornado_centavos')::bigint = 1500 then E'\n[ok] 1 estorno de 15,00' else E'\n[FALHOU] estornos: ' || (j->>'estornos') end;
  r := r || case when (j->>'confirmados_gerente')::int = 1 and (j->>'confirmado_gerente_centavos')::bigint = 2000 then E'\n[ok] 1 confirmado pelo gerente, 20,00' else E'\n[FALHOU] gerente: ' || (j->>'confirmados_gerente') end;
  r := r || case when j->'por_forma' = '{"PIX":{"quantidade":2,"total_centavos":3000},"CREDITO":{"quantidade":1,"total_centavos":2500},"DEBITO":{"quantidade":0,"total_centavos":0}}'::jsonb
                 then E'\n[ok] por forma: PIX 2/30,00, crédito 1/25,00, débito 0' else E'\n[FALHOU] por forma: ' || (j->>'por_forma') end;
  r := r || case when (j->>'ticket_medio_centavos')::bigint = 1833 then E'\n[ok] ticket médio 18,33 (5500/3 arredondado)' else E'\n[FALHOU] ticket médio: ' || (j->>'ticket_medio_centavos') end;
  r := r || case when (j->>'permanencia_media_minutos')::bigint = 95 then E'\n[ok] permanência média 95 min' else E'\n[FALHOU] permanência: ' || (j->>'permanencia_media_minutos') end;
  r := r || case when (j->>'entradas')::int = 6 then E'\n[ok] 6 entradas no dia (sem a do dia seguinte)' else E'\n[FALHOU] entradas: ' || (j->>'entradas') end;
  r := r || case when (j->>'no_patio_agora')::int = 1 then E'\n[ok] 1 no pátio' else E'\n[FALHOU] no pátio: ' || (j->>'no_patio_agora') end;
  r := r || case when (j->>'hora_maior_movimento')::int = 9 and (j->'entradas_por_hora'->>9)::int = 3 and jsonb_array_length(j->'entradas_por_hora') = 24
                 then E'\n[ok] maior movimento às 9h (3 entradas), 24 horas' else E'\n[FALHOU] por hora: ' || (j->>'entradas_por_hora') end;
  r := r || case when (j->>'inclui_simulados')::boolean = false then E'\n[ok] sem simulados' else E'\n[FALHOU] simulados' end;

  -- Período de dois dias: o dia 11 entra
  execute 'set local role authenticated';
  j := public.resumo_periodo(ea, dia, dia + 1);
  execute 'reset role';
  r := r || case when (j->>'faturamento_centavos')::bigint = 6499 and jsonb_array_length(j->'por_dia') = 2
                      and (j->'por_dia'->1->>'total_centavos')::bigint = 999
                 then E'\n[ok] período de 2 dias: 64,99, dia 11 com 9,99' else E'\n[FALHOU] período: ' || j::text end;

  -- Como o dono B: não pode ver nada do A
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.resumo_periodo(ea, dia, dia);
  execute 'reset role';
  r := r || case when (j->>'faturamento_centavos')::bigint = 0 and (j->>'saidas')::int = 0
                      and (j->>'entradas')::int = 0 and (j->>'no_patio_agora')::int = 0
                 then E'\n[ok] dono B não vê o resumo do A (tudo zero)' else E'\n[FALHOU] dono B viu dados do A' end;

  -- Sem login: não pode chamar
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    execute 'set local role anon';
    perform public.resumo_periodo(ea, dia, dia);
    r := r || E'\n[FALHOU] anon conseguiu chamar';
  exception when insufficient_privilege then r := r || E'\n[ok] anon não pode chamar';
  end;
  execute 'reset role';

  -- Entradas inválidas
  begin
    perform public.resumo_periodo(ea, dia, dia - 1);
    r := r || E'\n[FALHOU] fim antes do início aceito';
  exception when others then r := r || E'\n[ok] fim antes do início recusado';
  end;

  raise exception '%', r || E'\n(fim do teste: nada foi gravado)';
end
$teste$;
