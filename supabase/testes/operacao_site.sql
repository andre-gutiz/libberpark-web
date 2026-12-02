-- Teste da operação pelo site (O1)
--
-- Como usar: cole tudo no SQL Editor do Supabase e clique em Run.
-- O resultado aparece como um ERRO de propósito: o "raise exception" no fim
-- desfaz tudo, então nenhum dado de teste fica gravado.
-- Toda linha deve começar com [ok].

do $teste$
declare
  ua uuid := gen_random_uuid();   -- dono do A (e do C)
  ug uuid := gen_random_uuid();   -- gerente do A
  ub uuid := gen_random_uuid();   -- dono do B
  ea uuid; eb uuid; ec uuid; ta uuid;
  r text := '';
  j jsonb; s text; n bigint; v int;
  tabela jsonb := '{"versao":1,"regras":[{"veiculo":"CARRO","toleranciaEntradaMin":10,"faixas":[{"ateMin":60,"valorCentavos":1200}],"adicional":{"aCadaMin":30,"valorCentavos":500},"teto24hCentavos":6000,"toleranciaSaidaMin":0}]}';

  -- roda um comando e devolve a mensagem de erro (ou 'sem erro')
  -- (PL/pgSQL não tem função local: usamos blocos begin/exception abaixo)
begin
  insert into auth.users (id, email, aud, role) values
    (ua, 'o1-a@exemplo.invalid', 'authenticated', 'authenticated'),
    (ug, 'o1-g@exemplo.invalid', 'authenticated', 'authenticated'),
    (ub, 'o1-b@exemplo.invalid', 'authenticated', 'authenticated');
  insert into public.estabelecimentos (documento, nome_fantasia) values ('77777777000177', 'O1 A') returning id into ea;
  insert into public.estabelecimentos (documento, nome_fantasia) values ('88888888000188', 'O1 B') returning id into eb;
  insert into public.estabelecimentos (documento, nome_fantasia) values ('99999999000199', 'O1 C sem máquina') returning id into ec;
  insert into public.terminais (estabelecimento_id, serial, apelido, chave_hash)
    values (ea, 'O1-A', 'Caixa', privado.hash_chave('chave-a')) returning id into ta;
  insert into public.acessos (user_id, estabelecimento_id, papel) values (ua, ea, 'dono'), (ug, ea, 'gerente'), (ub, eb, 'dono'), (ua, ec, 'dono');
  -- carro que entrou pela A960 (ticket 5)
  insert into public.entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em)
    values ('O1-A-ENTRADA-5', ea, ta, 5, 'AAA0005', 'CARRO', now() - interval '2 hours');

  -- ------------------------------------------------------------------ acesso
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.registrar_entrada_web(ea, 'ABC1D23', 'CARRO');
    r := r || E'\n[FALHOU] dono de outro estacionamento deu entrada';
  exception when others then
    r := r || case when sqlerrm like 'Sem acesso%' then E'\n[ok] dono de outro estacionamento não dá entrada' else E'\n[FALHOU] erro inesperado: ' || sqlerrm end;
  end;
  begin
    perform public.registrar_saida_web('O1-A-ENTRADA-5', 'DINHEIRO', 1000);
    r := r || E'\n[FALHOU] dono de outro estacionamento deu saída';
  exception when others then
    r := r || case when sqlerrm like 'Sem acesso%' then E'\n[ok] dono de outro estacionamento não dá saída' else E'\n[FALHOU] erro inesperado: ' || sqlerrm end;
  end;
  begin
    insert into public.entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em)
      values ('X', ea, ta, 99, 'AAA0099', 'CARRO', now());
    r := r || E'\n[FALHOU] site gravou direto na tabela';
  exception when insufficient_privilege then
    r := r || E'\n[ok] site não grava direto nas tabelas (só pelas funções)';
  end;

  -- ------------------------------------------------------------------ entrada pelo site
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  j := public.registrar_entrada_web(ea, 'abc-1d23', 'CARRO');
  r := r || case when (j ->> 'ticket') = '900001' and (j ->> 'placa') = 'ABC1D23' and (j ->> 'id') = 'O1-A-ENTRADA-900001'
                 then E'\n[ok] entrada pelo site: ticket 900001 na A960, placa normalizada'
                 else E'\n[FALHOU] entrada: ' || j::text end;
  begin
    perform public.registrar_entrada_web(ea, 'ABC1D23', 'MOTO');
    r := r || E'\n[FALHOU] placa repetida entrou';
  exception when others then
    r := r || case when sqlerrm like '%já está no pátio (ticket 900001)%' then E'\n[ok] placa que já está no pátio é recusada' else E'\n[FALHOU] erro inesperado: ' || sqlerrm end;
  end;
  begin
    perform public.registrar_entrada_web(ea, 'AB12', 'CARRO');
    r := r || E'\n[FALHOU] placa inválida entrou';
  exception when others then
    r := r || case when sqlerrm like 'Placa inválida%' then E'\n[ok] placa inválida é recusada' else E'\n[FALHOU] erro inesperado: ' || sqlerrm end;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', ug, 'role', 'authenticated')::text, true);
  j := public.registrar_entrada_web(ea, 'XYZ9A87', 'MOTO');
  r := r || case when (j ->> 'ticket') = '900002' then E'\n[ok] gerente também dá entrada; próximo número 900002' else E'\n[FALHOU] gerente: ' || j::text end;

  select count(*) into n from public.patio_agora(ea);
  r := r || case when n = 3 then E'\n[ok] pátio mostra os 3 (A960 + site)' else E'\n[FALHOU] pátio: ' || n end;

  -- ------------------------------------------------------------------ saída pelo site
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  begin
    perform public.registrar_saida_web('O1-A-ENTRADA-5', 'DEBITO', 1000);
    r := r || E'\n[FALHOU] site usou forma da A960';
  exception when others then
    r := r || case when sqlerrm like 'Escolha como foi pago%' then E'\n[ok] site só usa Dinheiro, cartão/PIX externo ou sem cobrança' else E'\n[FALHOU] erro inesperado: ' || sqlerrm end;
  end;
  begin
    perform public.registrar_saida_web('O1-A-ENTRADA-5', 'SEM_COBRANCA', 500);
    r := r || E'\n[FALHOU] sem cobrança com valor';
  exception when others then
    r := r || E'\n[ok] sem cobrança precisa de valor zero';
  end;
  j := public.registrar_saida_web('O1-A-ENTRADA-5', 'DINHEIRO', 1500);
  r := r || case when (j ->> 'id') = 'O1-A-SAIDA-5' then E'\n[ok] baixa pelo site no ticket 5 da A960 (mesmo número)' else E'\n[FALHOU] saída: ' || j::text end;
  begin
    perform public.registrar_saida_web('O1-A-ENTRADA-5', 'DINHEIRO', 1500);
    r := r || E'\n[FALHOU] saiu duas vezes';
  exception when others then
    r := r || case when sqlerrm like 'Este veículo já saiu%' then E'\n[ok] segunda saída do mesmo ticket é recusada' else E'\n[FALHOU] erro inesperado: ' || sqlerrm end;
  end;
  select (r2 -> 'por_forma' -> 'DINHEIRO' ->> 'total_centavos') into s
    from (select public.resumo_periodo(ea, (now() at time zone 'America/Sao_Paulo')::date, (now() at time zone 'America/Sao_Paulo')::date) as r2) x;
  r := r || case when s = '1500' then E'\n[ok] resumo do caixa conta o dinheiro (R$ 15,00)' else E'\n[FALHOU] resumo: ' || coalesce(s, 'null') end;
  select count(*) into n from public.movimentacoes(ea, current_date - 1, current_date + 1, p_situacao => 'DINHEIRO');
  r := r || case when n = 1 then E'\n[ok] movimentações filtra por Dinheiro' else E'\n[FALHOU] filtro dinheiro: ' || n end;

  -- ------------------------------------------------------------------ tabela pelo site
  begin
    perform public.salvar_tarifas_web(ea, '{"regras":[{"veiculo":"AVIAO","faixas":[]}]}'::jsonb, ta);
    r := r || E'\n[FALHOU] tabela inválida salva';
  exception when others then
    r := r || case when sqlerrm like 'Tabela inválida%' then E'\n[ok] tabela inválida é recusada' else E'\n[FALHOU] erro inesperado: ' || sqlerrm end;
  end;
  j := public.salvar_tarifas_web(ea, tabela, ta);
  v := (j ->> 'versao')::int;
  r := r || case when v >= extract(epoch from now())::int - 5 then E'\n[ok] tabela salva pelo site (versão = momento)' else E'\n[FALHOU] tabela: ' || j::text end;

  -- ------------------------------------------------------------------ estacionamento sem A960
  j := public.registrar_entrada_web(ec, 'QWE1234', 'CARRO');
  r := r || case when (j ->> 'ticket') = '900001' and (j ->> 'terminal') = 'Site' then E'\n[ok] sem A960: entrada pela máquina virtual "Site"' else E'\n[FALHOU] sem máquina: ' || j::text end;
  j := public.salvar_tarifas_web(ec, tabela);
  r := r || case when (j ->> 'terminal') = 'Site' then E'\n[ok] sem A960: tabela editável no site' else E'\n[FALHOU] tabela sem máquina: ' || j::text end;

  -- ------------------------------------------------------------------ a máquina fica sabendo
  execute 'reset role';
  j := public.receber_eventos('O1-A', 'chave-a', jsonb_build_array(jsonb_build_object(
         'id', 'O1-A-STATUS-1', 'tipo', 'TERMINAL_STATUS', 'versao', 1,
         'ocorridoEm', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'terminal', 'O1-A',
         'dados', '{"versaoApp":"1.0"}'::jsonb)));
  r := r || case when jsonb_array_length(j -> 'remotos' -> 'entradas') = 2
                  and (j -> 'remotos' -> 'saidas' -> 0 ->> 'ticket') = '5'
                  and (j -> 'remotos' -> 'saidas' -> 0 ->> 'forma') = 'DINHEIRO'
                  and (j -> 'remotos' -> 'tarifas' ->> 'versao')::int = v
                 then E'\n[ok] resposta à máquina traz 2 entradas, a baixa do ticket 5 e a tabela'
                 else E'\n[FALHOU] remotos: ' || (j -> 'remotos')::text end;

  -- eco: a máquina aplicou e manda de volta
  j := public.receber_eventos('O1-A', 'chave-a', jsonb_build_array(
    jsonb_build_object('id', 'O1-A-ENTRADA-900001', 'tipo', 'ENTRADA_REGISTRADA', 'versao', 1,
      'ocorridoEm', '2026-12-02T10:00:00Z', 'terminal', 'O1-A',
      'dados', jsonb_build_object('ticket', 900001, 'placa', 'ABC1D23', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-12-02T10:00:00Z')),
    jsonb_build_object('id', 'O1-A-SAIDA-5', 'tipo', 'SAIDA_REGISTRADA', 'versao', 1,
      'ocorridoEm', '2026-12-02T10:05:00Z', 'terminal', 'O1-A',
      'dados', jsonb_build_object('ticket', 5, 'placa', 'AAA0005', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-12-02T08:00:00Z',
                                  'saidaEm', '2026-12-02T10:05:00Z', 'valorCentavos', 1500, 'forma', 'DINHEIRO', 'idTransacao', null)),
    jsonb_build_object('id', 'O1-A-TARIFAS-' || v, 'tipo', 'TARIFAS_ALTERADAS', 'versao', 1,
      'ocorridoEm', '2026-12-02T10:05:00Z', 'terminal', 'O1-A',
      'dados', jsonb_build_object('versao', v, 'configuracao', tabela))));
  r := r || case when jsonb_array_length(j -> 'aceitos') = 3
                  and jsonb_array_length(j -> 'remotos' -> 'entradas') = 1
                  and jsonb_array_length(j -> 'remotos' -> 'saidas') = 0
                  and (j -> 'remotos' -> 'tarifas') = 'null'::jsonb
                 then E'\n[ok] eco da máquina confirma: sobra só a entrada 900002'
                 else E'\n[FALHOU] eco: ' || j::text end;
  select count(*) into n from public.avisos where estabelecimento_id = ea;
  r := r || case when n = 0 then E'\n[ok] eco não gera aviso de duplicidade' else E'\n[FALHOU] avisos: ' || n end;
  select origem into s from public.tarifas where terminal_id = ta;
  r := r || case when s = 'WEB' then E'\n[ok] tabela continua marcada como alterada pelo site' else E'\n[FALHOU] origem tabela: ' || s end;
  select forma into s from public.saidas where id = 'O1-A-SAIDA-5';
  r := r || case when s = 'DINHEIRO' then E'\n[ok] saída do ticket 5 não mudou' else E'\n[FALHOU] forma: ' || s end;

  -- duplicidade: site baixou o 900002 e a máquina (sem internet) cobrou no cartão
  execute 'set local role authenticated';
  perform public.registrar_saida_web('O1-A-ENTRADA-900002', 'PIX_EXTERNO', 800);
  execute 'reset role';
  j := public.receber_eventos('O1-A', 'chave-a', jsonb_build_array(
    jsonb_build_object('id', 'O1-A-SAIDA-900002', 'tipo', 'SAIDA_REGISTRADA', 'versao', 1,
      'ocorridoEm', '2026-12-02T11:00:00Z', 'terminal', 'O1-A',
      'dados', jsonb_build_object('ticket', 900002, 'placa', 'XYZ9A87', 'tipoVeiculo', 'MOTO', 'entradaEm', '2026-12-02T10:30:00Z',
                                  'saidaEm', '2026-12-02T11:00:00Z', 'valorCentavos', 800, 'forma', 'CREDITO', 'idTransacao', '123'))));
  select count(*) into n from public.avisos where estabelecimento_id = ea and tipo = 'SAIDA_DUPLICADA';
  select forma into s from public.saidas where id = 'O1-A-SAIDA-900002';
  r := r || case when n = 1 and s = 'PIX_EXTERNO' and jsonb_array_length(j -> 'aceitos') = 1
                 then E'\n[ok] saída em duplicidade: vale a do site e fica um aviso para o dono'
                 else E'\n[FALHOU] duplicidade: avisos=' || n || ' forma=' || coalesce(s, 'null') || ' ' || j::text end;
  select sum(valor_centavos) into n from public.saidas where estabelecimento_id = ea;
  r := r || case when n = 2300 then E'\n[ok] valor nunca é somado duas vezes (15,00 + 8,00)' else E'\n[FALHOU] soma: ' || n end;

  -- tabela mais nova feita na máquina vence a do site
  j := public.receber_eventos('O1-A', 'chave-a', jsonb_build_array(
    jsonb_build_object('id', 'O1-A-TARIFAS-' || (v + 100), 'tipo', 'TARIFAS_ALTERADAS', 'versao', 1,
      'ocorridoEm', '2026-12-02T12:00:00Z', 'terminal', 'O1-A',
      'dados', jsonb_build_object('versao', v + 100, 'configuracao', tabela))));
  select origem into s from public.tarifas where terminal_id = ta;
  r := r || case when s = 'MAQUINA' then E'\n[ok] alteração mais recente (da máquina) vale' else E'\n[FALHOU] origem: ' || s end;

  -- máquina virtual não se conecta
  select serial into s from public.terminais where estabelecimento_id = ec and virtual;
  j := public.receber_eventos(s, 'qualquer', '[]'::jsonb);
  r := r || case when (j ->> 'erro') = 'terminal_nao_autorizado' then E'\n[ok] ninguém se passa pela máquina virtual' else E'\n[FALHOU] virtual: ' || j::text end;

  -- dono B não vê nada do A, nem os avisos
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.avisos;
  r := r || case when n = 0 then E'\n[ok] dono B não vê avisos do A' else E'\n[FALHOU] avisos visíveis: ' || n end;

  raise exception E'Resultado (nada foi gravado):%', r;
end
$teste$;
