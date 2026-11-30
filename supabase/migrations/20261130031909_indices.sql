-- W1 · Migration 3: índices (atalhos de busca para o painel não ficar lento)
--
-- Um índice é como o índice de um livro: o banco acha as linhas sem ler a tabela inteira.
-- As chaves únicas da migration 1 já criaram alguns (ex.: saidas por terminal + ticket,
-- que serve para achar "entradas sem saída" = pátio agora).

-- Visão geral, Relatórios e Movimentações: saídas de um estabelecimento num período
create index saidas_estab_saida_em_idx
  on public.saidas (estabelecimento_id, saida_em desc);

-- Entradas por hora, Movimentações e Pátio agora
create index entradas_estab_entrada_em_idx
  on public.entradas (estabelecimento_id, entrada_em desc);

-- Filtro por placa em Movimentações
create index entradas_estab_placa_idx on public.entradas (estabelecimento_id, placa);
create index saidas_estab_placa_idx   on public.saidas   (estabelecimento_id, placa);

-- Evento VENDA_ESTORNADA chega pelo id da transação
create index saidas_terminal_id_transacao_idx
  on public.saidas (terminal_id, id_transacao)
  where id_transacao is not null;

-- Chaves estrangeiras (o Supabase avisa quando elas ficam sem índice)
create index terminais_estab_idx         on public.terminais (estabelecimento_id);
create index acessos_estab_idx           on public.acessos (estabelecimento_id);
create index entradas_terminal_estab_idx on public.entradas (terminal_id, estabelecimento_id);
create index saidas_terminal_estab_idx   on public.saidas (terminal_id, estabelecimento_id);
create index tarifas_terminal_estab_idx  on public.tarifas (terminal_id, estabelecimento_id);

-- Diagnóstico: eventos de uma máquina, os mais recentes primeiro, e os que deram erro
create index eventos_terminal_recebido_idx
  on public.eventos_recebidos (terminal_id, recebido_em desc);
create index eventos_nao_processados_idx
  on public.eventos_recebidos (recebido_em)
  where not processado;
