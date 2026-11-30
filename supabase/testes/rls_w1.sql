-- Teste das regras do banco e do RLS (W1)
--
-- Como usar: cole tudo no SQL Editor do Supabase e clique em Run.
-- O resultado aparece como um ERRO de propósito: o "raise exception" no fim
-- desfaz tudo, então nenhum dado de teste fica gravado.
-- Toda linha deve começar com [ok] ou bater com o "esperado".

do $teste$
declare
  ua uuid := gen_random_uuid();
  ub uuid := gen_random_uuid();
  uc uuid := gen_random_uuid();  -- usuário logado sem nenhum acesso
  ea uuid; eb uuid; ta uuid; tb uuid;
  r text := '';
  n int; s text;
begin
  -- dados falsos (como postgres)
  insert into auth.users (id, email, aud, role) values
    (ua, 'teste-a@exemplo.invalid', 'authenticated', 'authenticated'),
    (ub, 'teste-b@exemplo.invalid', 'authenticated', 'authenticated'),
    (uc, 'teste-c@exemplo.invalid', 'authenticated', 'authenticated');
  insert into estabelecimentos (documento, nome_fantasia) values ('11111111000111', 'Estac A') returning id into ea;
  insert into estabelecimentos (documento, nome_fantasia) values ('22222222000122', 'Estac B') returning id into eb;
  insert into terminais (estabelecimento_id, serial, chave_hash) values (ea, 'TESTE-A', 'hash-a') returning id into ta;
  insert into terminais (estabelecimento_id, serial, chave_hash) values (eb, 'TESTE-B', 'hash-b') returning id into tb;
  insert into acessos (user_id, estabelecimento_id) values (ua, ea), (ub, eb);
  insert into entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em)
    values ('TESTE-A-ENTRADA-1', ea, ta, 1, 'AAA1A11', 'CARRO', now() - interval '2 hours'),
           ('TESTE-A-ENTRADA-2', ea, ta, 2, 'AAA2A22', 'MOTO',  now() - interval '1 hour'),
           ('TESTE-B-ENTRADA-1', eb, tb, 1, 'BBB1B11', 'UTILITARIO', now() - interval '3 hours');
  insert into saidas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em, saida_em, valor_centavos, forma, id_transacao)
    values ('TESTE-A-SAIDA-1', ea, ta, 1, 'AAA1A11', 'CARRO', now() - interval '2 hours', now(), 1800, 'CREDITO', '000111'),
           ('TESTE-B-SAIDA-1', eb, tb, 1, 'BBB1B11', 'UTILITARIO', now() - interval '3 hours', now(), 2500, 'PIX', '000222');

  -- regras do banco (como postgres): devem recusar
  begin
    insert into saidas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em, saida_em, valor_centavos, forma)
      values ('X1', ea, tb, 9, 'AAA', 'CARRO', now(), now(), 100, 'PIX');
    r := r || E'\n[FALHOU] saída com terminal de outro estabelecimento foi aceita';
  exception when others then r := r || E'\n[ok] terminal de outro estabelecimento recusado';
  end;
  begin
    insert into saidas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em, saida_em, valor_centavos, forma)
      values ('X2', ea, ta, 9, 'AAA', 'CARRO', now(), now(), -1, 'PIX');
    r := r || E'\n[FALHOU] valor negativo aceito';
  exception when others then r := r || E'\n[ok] valor negativo recusado';
  end;
  begin
    insert into saidas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em, saida_em, valor_centavos, forma)
      values ('TESTE-A-SAIDA-1', ea, ta, 1, 'AAA1A11', 'CARRO', now(), now(), 1800, 'CREDITO');
    r := r || E'\n[FALHOU] saída duplicada aceita';
  exception when others then r := r || E'\n[ok] saída duplicada (mesmo id) recusada';
  end;
  begin
    insert into entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em)
      values ('X3', ea, ta, 50, 'ABC-1234', 'CARRO', now());
    r := r || E'\n[FALHOU] placa com traço aceita';
  exception when others then r := r || E'\n[ok] placa com traço recusada';
  end;

  -- ===== usuário A logado =====
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from estabelecimentos; r := r || E'\nA vê estabelecimentos: ' || n || ' (esperado 1)';
  select string_agg(nome_fantasia, ',') into s from estabelecimentos; r := r || ' -> ' || coalesce(s,'-');
  select count(*) into n from entradas;  r := r || E'\nA vê entradas: ' || n || ' (esperado 2)';
  select count(*) into n from saidas;    r := r || E'\nA vê saídas: ' || n || ' (esperado 1)';
  select string_agg(serial, ',') into s from (select serial from terminais) t; r := r || E'\nA vê terminais: ' || coalesce(s,'-') || ' (esperado TESTE-A)';
  begin
    select string_agg(chave_hash, ',') into s from terminais;
    r := r || E'\n[FALHOU] A leu chave_hash';
  exception when others then r := r || E'\n[ok] A não lê chave_hash';
  end;
  begin
    insert into entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em)
      values ('HACK', ea, ta, 99, 'XXX', 'CARRO', now());
    r := r || E'\n[FALHOU] A inseriu entrada';
  exception when others then r := r || E'\n[ok] A não insere';
  end;
  begin
    update saidas set valor_centavos = 0;
    get diagnostics n = row_count;
    r := r || case when n = 0 then E'\n[ok] A não altera (0 linhas)' else E'\n[FALHOU] A alterou ' || n end;
  exception when others then r := r || E'\n[ok] A não altera';
  end;
  begin
    delete from saidas;
    get diagnostics n = row_count;
    r := r || case when n = 0 then E'\n[ok] A não apaga (0 linhas)' else E'\n[FALHOU] A apagou ' || n end;
  exception when others then r := r || E'\n[ok] A não apaga';
  end;
  begin
    select count(*) into n from eventos_recebidos;
    r := r || E'\n[FALHOU] A leu eventos_recebidos';
  exception when others then r := r || E'\n[ok] A não lê eventos_recebidos';
  end;
  execute 'reset role';

  -- ===== usuário B logado =====
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select string_agg(nome_fantasia, ',') into s from estabelecimentos; r := r || E'\nB vê estabelecimentos: ' || coalesce(s,'-') || ' (esperado Estac B)';
  select count(*) into n from saidas; r := r || E'\nB vê saídas: ' || n || ' (esperado 1)';
  select string_agg(placa, ',') into s from entradas; r := r || E'\nB vê placas: ' || coalesce(s,'-') || ' (esperado BBB1B11)';
  execute 'reset role';

  -- ===== usuário C logado, sem acesso =====
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from saidas; r := r || E'\nC (sem acesso) vê saídas: ' || n || ' (esperado 0)';
  execute 'reset role';

  -- ===== visitante sem login =====
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  begin
    select count(*) into n from saidas;
    r := r || E'\n[FALHOU] visitante leu saídas: ' || n;
  exception when others then r := r || E'\n[ok] visitante não lê nada';
  end;
  execute 'reset role';

  -- desfaz tudo: nenhum dado de teste fica no banco
  raise exception 'RESULTADO DO TESTE (tudo desfeito):%', r;
end
$teste$;
