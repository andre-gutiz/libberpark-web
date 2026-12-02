-- Teste da lógica de receber_eventos (W2)
--
-- Como usar: cole tudo no SQL Editor do Supabase e clique em Run.
-- O resultado aparece como um ERRO de propósito: o "raise exception" no fim
-- desfaz tudo, então nenhum dado de teste fica gravado.
-- Nenhuma linha pode começar com [FALHOU].

do $teste$
declare
  s    text := 'TESTE-W2';
  ea   uuid;
  k    text;
  res  jsonb;
  lote jsonb;
  base jsonb;
  r    text := '';
  n    int;
  x    text;
begin
  insert into public.estabelecimentos (documento, nome_fantasia)
  values ('99999999000199', 'Estac Teste W2') returning id into ea;
  k := privado.cadastrar_terminal(s, '99999999000199', 'Teste W2');   -- CNPJ já existe: só liga a máquina
  base := jsonb_build_object('versao', 1, 'ocorridoEm', '2026-11-29T18:00:00Z', 'terminal', s);

  r := r || E'\n' || case when length(k) = 43 then '[ok] ' else '[FALHOU] ' end || 'chave gerada com 43 caracteres';
  select count(*) into n from public.terminais where serial = s and chave_hash = privado.hash_chave(k);
  r := r || E'\n' || case when n = 1 then '[ok] ' else '[FALHOU] ' end || 'banco guarda só o hash da chave';

  -- ===== autenticação =====
  res := public.receber_eventos(s, 'chave-errada', '[]');
  r := r || E'\n' || case when res ->> 'erro' = 'terminal_nao_autorizado' then '[ok] ' else '[FALHOU] ' end || 'chave errada recusada';
  res := public.receber_eventos('SERIAL-INEXISTENTE', k, '[]');
  r := r || E'\n' || case when res ->> 'erro' = 'terminal_nao_autorizado' then '[ok] ' else '[FALHOU] ' end || 'serial inexistente recusado';
  select jsonb_agg(g) into lote from generate_series(1, 101) g;
  res := public.receber_eventos(s, k, lote);
  r := r || E'\n' || case when res ->> 'erro' = 'lote_maior_que_100' then '[ok] ' else '[FALHOU] ' end || 'lote com 101 eventos recusado';

  -- ===== entrada + saída normais =====
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-ENTRADA-1', 'tipo', 'ENTRADA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 1, 'placa', 'ABC1D23', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-11-29T15:00:00Z')),
    base || jsonb_build_object('id', s || '-SAIDA-1', 'tipo', 'SAIDA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 1, 'placa', 'ABC1D23', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-11-29T15:00:00Z',
                         'saidaEm', '2026-11-29T18:00:00Z', 'valorCentavos', 1800, 'forma', 'CREDITO',
                         'idTransacao', 'T1', 'confirmadoGerente', false)));
  res := public.receber_eventos(s, k, lote);
  r := r || E'\n' || case when jsonb_array_length(res -> 'aceitos') = 2 and jsonb_array_length(res -> 'recusados') = 0
                          then '[ok] ' else '[FALHOU] ' end || 'entrada + saída aceitas ' || res::text;

  -- ===== mesmo lote de novo =====
  res := public.receber_eventos(s, k, lote);
  select count(*) into n from public.entradas where terminal_id = (select id from public.terminais where serial = s);
  r := r || E'\n' || case when jsonb_array_length(res -> 'aceitos') = 2 and n = 1 then '[ok] ' else '[FALHOU] ' end
         || 'reenvio volta como aceito e não duplica (entradas = ' || n || ')';
  select count(*) into n from public.saidas where estabelecimento_id = ea;
  r := r || E'\n' || case when n = 1 then '[ok] ' else '[FALHOU] ' end || 'saídas = ' || n || ' (esperado 1)';

  -- ===== saída antes da entrada =====
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-SAIDA-2', 'tipo', 'SAIDA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 2, 'placa', 'MOT0A12', 'tipoVeiculo', 'MOTO', 'entradaEm', '2026-11-29T16:00:00Z',
                         'saidaEm', '2026-11-29T17:00:00Z', 'valorCentavos', 500, 'forma', 'PIX', 'idTransacao', 'T2')));
  res := public.receber_eventos(s, k, lote);
  select count(*) into n from public.entradas where estabelecimento_id = ea;
  r := r || E'\n' || case when n = 2 then '[ok] ' else '[FALHOU] ' end || 'saída sem entrada cria a entrada (entradas = ' || n || ')';
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-ENTRADA-2', 'tipo', 'ENTRADA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 2, 'placa', 'MOT0A12', 'tipoVeiculo', 'MOTO', 'entradaEm', '2026-11-29T16:00:00Z')));
  res := public.receber_eventos(s, k, lote);
  select count(*) into n from public.entradas where estabelecimento_id = ea;
  r := r || E'\n' || case when jsonb_array_length(res -> 'aceitos') = 1 and n = 2 then '[ok] ' else '[FALHOU] ' end
         || 'entrada atrasada aceita sem duplicar (entradas = ' || n || ')';

  -- ===== estorno antes da saída =====
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-ESTORNO-T3', 'tipo', 'VENDA_ESTORNADA', 'dados',
      jsonb_build_object('idTransacao', 'T3', 'estornadaEm', '2026-11-29T19:00:00Z')));
  res := public.receber_eventos(s, k, lote);
  select count(*) into n from public.eventos_recebidos where id = s || '-ESTORNO-T3' and not processado and erro is null;
  r := r || E'\n' || case when jsonb_array_length(res -> 'aceitos') = 1 and n = 1 then '[ok] ' else '[FALHOU] ' end
         || 'estorno sem saída aceito e fica pendente';
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-SAIDA-3', 'tipo', 'SAIDA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 3, 'placa', 'UTI1L00', 'tipoVeiculo', 'UTILITARIO', 'entradaEm', '2026-11-29T16:30:00Z',
                         'saidaEm', '2026-11-29T18:30:00Z', 'valorCentavos', 2500, 'forma', 'DEBITO', 'idTransacao', 'T3')));
  res := public.receber_eventos(s, k, lote);
  select count(*) into n from public.saidas where estabelecimento_id = ea and ticket = 3 and estornada_em is not null;
  r := r || E'\n' || case when n = 1 then '[ok] ' else '[FALHOU] ' end || 'saída que chega depois já vem estornada';
  select count(*) into n from public.eventos_recebidos where id = s || '-ESTORNO-T3' and processado;
  r := r || E'\n' || case when n = 1 then '[ok] ' else '[FALHOU] ' end || 'estorno pendente marcado como processado';

  -- ===== estorno depois da saída =====
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-ESTORNO-T1', 'tipo', 'VENDA_ESTORNADA', 'dados',
      jsonb_build_object('idTransacao', 'T1', 'estornadaEm', '2026-11-29T18:10:00Z')));
  res := public.receber_eventos(s, k, lote);
  select count(*) into n from public.saidas where estabelecimento_id = ea and ticket = 1 and estornada_em is not null;
  r := r || E'\n' || case when n = 1 then '[ok] ' else '[FALHOU] ' end || 'estorno marca a saída';

  -- ===== inválidos (8 ruins + 1 bom no mesmo lote) =====
  select count(*) into n from public.eventos_recebidos where terminal_id = (select id from public.terminais where serial = s);
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-SAIDA-11', 'tipo', 'SAIDA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 11, 'placa', 'AAA1A11', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-11-29T15:00:00Z',
                         'saidaEm', '2026-11-29T18:00:00Z', 'valorCentavos', -100, 'forma', 'PIX')),
    base || jsonb_build_object('id', s || '-X-1', 'tipo', 'EVENTO_MALUCO', 'dados', '{}'::jsonb),
    jsonb_build_object('id', 'OUTRO-ENTRADA-1', 'tipo', 'ENTRADA_REGISTRADA', 'versao', 1,
                       'ocorridoEm', '2026-11-29T18:00:00Z', 'terminal', 'OUTRO', 'dados', '{}'::jsonb),
    base || jsonb_build_object('id', s || '-ENTRADA-12', 'tipo', 'ENTRADA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 12, 'placa', 'ABC-1234', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-11-29T15:00:00Z')),
    base || jsonb_build_object('id', s || '-SAIDA-99', 'tipo', 'SAIDA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 13, 'placa', 'AAA1A11', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-11-29T15:00:00Z',
                         'saidaEm', '2026-11-29T18:00:00Z', 'valorCentavos', 100, 'forma', 'PIX')),
    base || jsonb_build_object('id', s || '-ENTRADA-14', 'tipo', 'ENTRADA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 14, 'placa', 'AAA1A11', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-11-29 15:00:00')),
    base || jsonb_build_object('id', s || '-SAIDA-15', 'tipo', 'SAIDA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 15, 'placa', 'AAA1A11', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-11-29T15:00:00Z',
                         'saidaEm', '2026-11-29T18:00:00Z', 'valorCentavos', 18.5, 'forma', 'PIX')),
    base || jsonb_build_object('id', s || '-ENTRADA-16', 'tipo', 'ENTRADA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 16, 'placa', 'AAA1A11', 'tipoVeiculo', 'CAMINHAO', 'entradaEm', '2026-11-29T15:00:00Z')),
    base || jsonb_build_object('id', s || '-ENTRADA-10', 'tipo', 'ENTRADA_REGISTRADA', 'dados',
      jsonb_build_object('ticket', 10, 'placa', 'BOM1A10', 'tipoVeiculo', 'CARRO', 'entradaEm', '2026-11-29T15:00:00Z')));
  res := public.receber_eventos(s, k, lote);
  r := r || E'\n' || case when jsonb_array_length(res -> 'recusados') = 8 and jsonb_array_length(res -> 'aceitos') = 1
                          then '[ok] ' else '[FALHOU] ' end || '8 inválidos recusados e 1 bom aceito no mesmo lote';
  select string_agg(e ->> 'motivo', E'\n      ') into x from jsonb_array_elements(res -> 'recusados') e;
  r := r || E'\n      ' || x;
  select count(*) - n into n from public.eventos_recebidos where terminal_id = (select id from public.terminais where serial = s);
  r := r || E'\n' || case when n = 1 then '[ok] ' else '[FALHOU] ' end || 'recusados não são gravados (novos eventos = ' || n || ')';

  -- ===== tarifas: versão antiga atrasada não sobrescreve =====
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-TARIFAS-2', 'tipo', 'TARIFAS_ALTERADAS', 'dados',
      jsonb_build_object('versao', 2, 'configuracao', jsonb_build_object('carro', 1800))),
    base || jsonb_build_object('id', s || '-TARIFAS-1', 'tipo', 'TARIFAS_ALTERADAS', 'dados',
      jsonb_build_object('versao', 1, 'configuracao', jsonb_build_object('carro', 1500))));
  res := public.receber_eventos(s, k, lote);
  select versao into n from public.tarifas where estabelecimento_id = ea;
  r := r || E'\n' || case when n = 2 then '[ok] ' else '[FALHOU] ' end || 'tarifas ficam na versão 2 (versão = ' || n || ')';

  -- ===== estabelecimento: CNPJ diferente recusado, igual atualiza =====
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-ESTAB-1', 'tipo', 'ESTABELECIMENTO_ATUALIZADO', 'dados',
      jsonb_build_object('documento', '11111111000111', 'nomeFantasia', 'Golpe')));
  res := public.receber_eventos(s, k, lote);
  select nome_fantasia into x from public.estabelecimentos where id = ea;
  r := r || E'\n' || case when jsonb_array_length(res -> 'recusados') = 1 and x = 'Estac Teste W2' then '[ok] ' else '[FALHOU] ' end
         || 'CNPJ diferente recusado e nome mantido';
  res := public.receber_eventos(s, k, lote);
  r := r || E'\n' || case when jsonb_array_length(res -> 'recusados') = 1 then '[ok] ' else '[FALHOU] ' end
         || 'reenvio do CNPJ diferente continua recusado';
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-ESTAB-2', 'tipo', 'ESTABELECIMENTO_ATUALIZADO', 'dados',
      jsonb_build_object('documento', '99999999000199', 'nomeFantasia', 'Nome Novo', 'telefone', '1133334444')));
  res := public.receber_eventos(s, k, lote);
  select nome_fantasia || ' / ' || telefone into x from public.estabelecimentos where id = ea;
  r := r || E'\n' || case when x = 'Nome Novo / 1133334444' then '[ok] ' else '[FALHOU] ' end || 'estabelecimento atualizado: ' || coalesce(x, '-');

  -- ===== status do terminal =====
  lote := jsonb_build_array(
    base || jsonb_build_object('id', s || '-STATUS-202611291800', 'tipo', 'TERMINAL_STATUS', 'dados',
      jsonb_build_object('versaoApp', '1.2.3', 'ambiente', 'hml', 'veiculosNoPatio', 4)));
  res := public.receber_eventos(s, k, lote);
  select versao_app || ' / ' || (ultimo_contato_em is not null)::text into x from public.terminais where serial = s;
  r := r || E'\n' || case when x = '1.2.3 / true' then '[ok] ' else '[FALHOU] ' end || 'status atualiza versão e último contato';
  r := r || E'\n' || case when res -> 'remotos' -> 'entradas' = '[]'::jsonb then '[ok] ' else '[FALHOU] ' end
         || 'resposta traz "remotos" vazio quando o site não fez nada (O1)';

  -- ===== terminal desativado =====
  update public.terminais set ativo = false where serial = s;
  res := public.receber_eventos(s, k, '[]');
  r := r || E'\n' || case when res ->> 'erro' = 'terminal_desativado' then '[ok] ' else '[FALHOU] ' end || 'terminal desativado recusado';

  -- ===== cliente novo: só serial + CNPJ; nome e endereço vêm da máquina =====
  k := privado.cadastrar_terminal('TESTE-W2-B', '12.345.678/0001-90', 'Cliente novo');
  select nome_fantasia into x from public.estabelecimentos where documento = '12345678000190';
  r := r || E'\n' || case when x = 'Aguardando dados da máquina' then '[ok] ' else '[FALHOU] ' end
         || 'CNPJ novo (com pontos e traço) cria estabelecimento provisório';
  lote := jsonb_build_array(jsonb_build_object(
    'id', 'TESTE-W2-B-ESTAB-1', 'tipo', 'ESTABELECIMENTO_ATUALIZADO', 'versao', 1,
    'ocorridoEm', '2026-11-29T18:00:00Z', 'terminal', 'TESTE-W2-B', 'dados',
    jsonb_build_object('documento', '12345678000190', 'nomeFantasia', 'Estacionamento do Zé',
                       'telefone', '11999990000', 'endereco', 'Rua A, 1')));
  res := public.receber_eventos('TESTE-W2-B', k, lote);
  select nome_fantasia || ' / ' || endereco into x from public.estabelecimentos where documento = '12345678000190';
  r := r || E'\n' || case when x = 'Estacionamento do Zé / Rua A, 1' then '[ok] ' else '[FALHOU] ' end
         || 'máquina preenche nome e endereço: ' || coalesce(x, '-');
  k := privado.cadastrar_terminal('TESTE-W2-C', '12345678000190', 'Segunda máquina');
  select count(*) into n from public.terminais t join public.estabelecimentos e on e.id = t.estabelecimento_id
   where e.documento = '12345678000190';
  r := r || E'\n' || case when n = 2 then '[ok] ' else '[FALHOU] ' end || 'segunda máquina do mesmo CNPJ entra no mesmo estabelecimento';
  begin
    perform privado.cadastrar_terminal('TESTE-W2-D', '123');
    r := r || E'\n[FALHOU] CNPJ inválido aceito';
  exception when others then r := r || E'\n[ok] CNPJ inválido recusado';
  end;

  -- ===== liberar acesso ao painel =====
  insert into auth.users (id, email, aud, role)
  values (gen_random_uuid(), 'dono-teste@exemplo.invalid', 'authenticated', 'authenticated');
  x := privado.liberar_acesso('Dono-Teste@exemplo.invalid', '12.345.678/0001-90');
  select count(*) into n from public.acessos a join auth.users u on u.id = a.user_id
   where u.email = 'dono-teste@exemplo.invalid';
  r := r || E'\n' || case when n = 1 then '[ok] ' else '[FALHOU] ' end || x;
  begin
    perform privado.liberar_acesso('ninguem@exemplo.invalid', '12345678000190');
    r := r || E'\n[FALHOU] acesso liberado para login inexistente';
  exception when others then r := r || E'\n[ok] login inexistente recusado';
  end;

  raise exception 'RESULTADO DO TESTE (tudo desfeito):%', r;
end
$teste$;
