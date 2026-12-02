-- O1 · receber_eventos passa a conversar nos dois sentidos com a máquina.
--
-- Mudanças em relação à versão da W2 (o resto é igual):
--   * aceita as formas novas (DINHEIRO, CARTAO_EXTERNO, PIX_EXTERNO);
--   * quando a máquina manda de volta algo que o SITE fez (o "eco": entrada 900001+,
--     baixa pelo site, tabela salva no site), marca como entregue;
--   * se a máquina deu saída num ticket que o site já tinha baixado (estava sem internet),
--     vale a primeira saída e fica um aviso "saída em duplicidade" para o dono;
--   * a resposta traz "remotos": o que o site fez para esta máquina e ela ainda não confirmou.
--     Apps antigos ignoram esse campo.

create or replace function public.receber_eventos(p_serial text, p_chave text, p_eventos jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t            public.terminais%rowtype;
  ev           jsonb;
  d            jsonb;
  v_id         text;
  v_tipo       text;
  v_versao     integer;
  v_ocorrido   timestamptz;
  v_inserido   text;
  v_existente  public.eventos_recebidos%rowtype;
  v_processado boolean;
  v_erro_regra text;
  aceitos      jsonb := '[]'::jsonb;
  recusados    jsonb := '[]'::jsonb;
  -- campos dos eventos
  v_ticket     bigint;
  v_placa      text;
  v_veiculo    text;
  v_entrada    timestamptz;
  v_saida      timestamptz;
  v_valor      bigint;
  v_forma      text;
  v_tid        text;
  v_confirmado boolean;
  v_estornada  timestamptz;
  v_versao_tar bigint;
  v_doc        text;
  v_ambiente   text;
  v_n          integer;
  pendente     record;
  v_web        public.saidas%rowtype;
  v_remotos    jsonb;
begin
  -- quem está enviando?
  select * into t from public.terminais where serial = p_serial;
  if not found or t.virtual or t.chave_hash <> privado.hash_chave(coalesce(p_chave, '')) then
    return jsonb_build_object('erro', 'terminal_nao_autorizado');
  end if;
  if not t.ativo then
    return jsonb_build_object('erro', 'terminal_desativado');
  end if;
  if jsonb_typeof(p_eventos) is distinct from 'array' then
    return jsonb_build_object('erro', 'eventos_deve_ser_lista');
  end if;
  if jsonb_array_length(p_eventos) > 100 then
    return jsonb_build_object('erro', 'lote_maior_que_100');
  end if;

  for ev in select value from jsonb_array_elements(p_eventos) loop
    v_id := case when jsonb_typeof(ev -> 'id') = 'string' then ev ->> 'id' end;

    -- cada evento é uma transação à parte: se der erro, só ele é desfeito
    begin
      if jsonb_typeof(ev) is distinct from 'object' then
        raise exception 'evento não é um objeto JSON';
      end if;

      -- envelope
      v_id       := privado.exigir_texto(ev, 'id');
      v_tipo     := privado.exigir_texto(ev, 'tipo');
      v_versao   := privado.exigir_inteiro(ev, 'versao');
      v_ocorrido := privado.exigir_horario_utc(ev, 'ocorridoEm');
      if privado.exigir_texto(ev, 'terminal') <> p_serial then
        raise exception 'terminal do evento (%) diferente do serial do cabeçalho', ev ->> 'terminal';
      end if;
      if v_versao < 1 then
        raise exception 'versao inválida: %', v_versao;
      end if;
      if v_tipo not in ('ENTRADA_REGISTRADA', 'SAIDA_REGISTRADA', 'VENDA_ESTORNADA',
                        'TARIFAS_ALTERADAS', 'ESTABELECIMENTO_ATUALIZADO', 'TERMINAL_STATUS') then
        raise exception 'tipo desconhecido: %', v_tipo;
      end if;
      if left(v_id, length(p_serial) + 1) <> p_serial || '-' then
        raise exception 'id deve começar com o serial do terminal';
      end if;
      if jsonb_typeof(ev -> 'dados') is distinct from 'object' then
        raise exception 'campo dados ausente ou não é objeto';
      end if;
      d := ev -> 'dados';

      -- guarda o bruto; se o id já existe, é reenvio
      v_inserido := null;
      insert into public.eventos_recebidos (id, terminal_id, tipo, versao, dados, ocorrido_em)
      values (v_id, t.id, v_tipo, v_versao, d, v_ocorrido)
      on conflict (id) do nothing
      returning id into v_inserido;

      if v_inserido is null then
        select * into v_existente from public.eventos_recebidos where id = v_id;
        if v_existente.terminal_id <> t.id then
          raise exception 'id já usado por outro terminal';
        elsif v_existente.erro is not null then
          recusados := recusados || jsonb_build_object('id', v_id, 'motivo', v_existente.erro);
        else
          aceitos := aceitos || to_jsonb(v_id);
        end if;
        continue;
      end if;

      v_processado := true;
      v_erro_regra := null;

      case v_tipo
      -- ---------------------------------------------------------------------
      when 'ENTRADA_REGISTRADA' then
        v_ticket := privado.exigir_inteiro(d, 'ticket');
        if v_id <> p_serial || '-ENTRADA-' || v_ticket then
          raise exception 'id esperado: %-ENTRADA-%', p_serial, v_ticket;
        end if;
        v_placa   := privado.exigir_placa(d);
        v_veiculo := privado.exigir_tipo_veiculo(d);
        v_entrada := privado.exigir_horario_utc(d, 'entradaEm');

        insert into public.entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em)
        values (v_id, t.estabelecimento_id, t.id, v_ticket, v_placa, v_veiculo, v_entrada)
        on conflict do nothing;   -- a saída pode já ter criado esta entrada

        -- eco de uma entrada feita pelo site: a máquina já tem o carro no pátio
        update public.entradas set entregue_maquina_em = now()
         where terminal_id = t.id and ticket = v_ticket and origem = 'WEB' and entregue_maquina_em is null;

      -- ---------------------------------------------------------------------
      when 'SAIDA_REGISTRADA' then
        v_ticket := privado.exigir_inteiro(d, 'ticket');
        if v_id <> p_serial || '-SAIDA-' || v_ticket then
          raise exception 'id esperado: %-SAIDA-%', p_serial, v_ticket;
        end if;
        v_placa   := privado.exigir_placa(d);
        v_veiculo := privado.exigir_tipo_veiculo(d);
        v_entrada := privado.exigir_horario_utc(d, 'entradaEm');
        v_saida   := privado.exigir_horario_utc(d, 'saidaEm');
        v_valor   := privado.exigir_inteiro(d, 'valorCentavos');
        if v_valor < 0 then
          raise exception 'valorCentavos negativo';
        end if;
        v_forma := privado.exigir_texto(d, 'forma');
        if v_forma not in ('DEBITO', 'CREDITO', 'PIX', 'SEM_COBRANCA', 'DINHEIRO', 'CARTAO_EXTERNO', 'PIX_EXTERNO') then
          raise exception 'forma inválida: %', v_forma;
        end if;
        v_tid := case when jsonb_typeof(d -> 'idTransacao') = 'string' and btrim(d ->> 'idTransacao') <> ''
                      then d ->> 'idTransacao' end;
        if d ? 'confirmadoGerente' and jsonb_typeof(d -> 'confirmadoGerente') <> 'null' then
          if jsonb_typeof(d -> 'confirmadoGerente') <> 'boolean' then
            raise exception 'confirmadoGerente deve ser true ou false';
          end if;
          v_confirmado := (d ->> 'confirmadoGerente')::boolean;
        else
          v_confirmado := coalesce(v_tid like 'GERENTE-%', false);
        end if;

        -- o site já deu baixa neste ticket?
        select * into v_web from public.saidas where terminal_id = t.id and ticket = v_ticket and origem = 'WEB';
        if found then
          -- a máquina já não tem o carro no pátio: a baixa do site conta como entregue
          update public.saidas set entregue_maquina_em = coalesce(entregue_maquina_em, now()) where id = v_web.id;
          if not (v_web.forma = v_forma and v_web.valor_centavos = v_valor) then
            -- não é o eco da baixa do site: a máquina cobrou de novo (estava sem internet).
            -- Vale a primeira saída; o dono confere pelo aviso.
            insert into public.avisos (estabelecimento_id, terminal_id, tipo, mensagem, dados)
            values (t.estabelecimento_id, t.id, 'SAIDA_DUPLICADA',
                    'Ticket ' || v_ticket || ' (' || v_placa || '): o site e a máquina deram saída. Vale a do site; confira a cobrança da máquina.',
                    jsonb_build_object('ticket', v_ticket, 'placa', v_placa,
                                       'site', jsonb_build_object('forma', v_web.forma, 'valorCentavos', v_web.valor_centavos, 'saidaEm', v_web.saida_em),
                                       'maquina', jsonb_build_object('forma', v_forma, 'valorCentavos', v_valor, 'saidaEm', v_saida, 'idTransacao', v_tid)));
          end if;
        else
          insert into public.saidas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo,
                                     entrada_em, saida_em, valor_centavos, forma, id_transacao, confirmado_gerente)
          values (v_id, t.estabelecimento_id, t.id, v_ticket, v_placa, v_veiculo,
                  v_entrada, v_saida, v_valor, v_forma, v_tid, v_confirmado)
          on conflict do nothing;
        end if;

        -- a entrada pode ter se perdido ou chegar depois: cria com os dados da saída
        insert into public.entradas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo, entrada_em)
        values (p_serial || '-ENTRADA-' || v_ticket, t.estabelecimento_id, t.id, v_ticket, v_placa, v_veiculo, v_entrada)
        on conflict do nothing;

        -- estorno que chegou antes desta saída
        if v_tid is not null then
          for pendente in
            select e.id, e.dados
            from public.eventos_recebidos e
            where e.terminal_id = t.id
              and e.tipo = 'VENDA_ESTORNADA'
              and not e.processado
              and e.erro is null
              and e.dados ->> 'idTransacao' = v_tid
          loop
            update public.saidas
               set estornada_em = coalesce(estornada_em, (pendente.dados ->> 'estornadaEm')::timestamptz)
             where terminal_id = t.id and id_transacao = v_tid;
            update public.eventos_recebidos set processado = true where id = pendente.id;
          end loop;
        end if;

      -- ---------------------------------------------------------------------
      when 'VENDA_ESTORNADA' then
        v_tid := privado.exigir_texto(d, 'idTransacao');
        if v_id <> p_serial || '-ESTORNO-' || v_tid then
          raise exception 'id esperado: %-ESTORNO-%', p_serial, v_tid;
        end if;
        v_estornada := privado.exigir_horario_utc(d, 'estornadaEm');

        update public.saidas
           set estornada_em = coalesce(estornada_em, v_estornada)
         where terminal_id = t.id and id_transacao = v_tid;
        get diagnostics v_n = row_count;
        if v_n = 0 then
          v_processado := false;   -- pendente: aplicado quando a saída chegar
        end if;

      -- ---------------------------------------------------------------------
      when 'TARIFAS_ALTERADAS' then
        v_versao_tar := privado.exigir_inteiro(d, 'versao');
        if v_id <> p_serial || '-TARIFAS-' || v_versao_tar then
          raise exception 'id esperado: %-TARIFAS-%', p_serial, v_versao_tar;
        end if;
        if jsonb_typeof(d -> 'configuracao') is distinct from 'object' then
          raise exception 'campo configuracao ausente ou não é objeto';
        end if;

        -- vale a mais recente (site ou máquina)
        insert into public.tarifas (terminal_id, estabelecimento_id, versao, configuracao, origem)
        values (t.id, t.estabelecimento_id, v_versao_tar, d -> 'configuracao', 'MAQUINA')
        on conflict (terminal_id) do update
          set versao = excluded.versao,
              configuracao = excluded.configuracao,
              recebido_em = now(),
              origem = 'MAQUINA',
              alterado_por = null,
              entregue_maquina_em = null
          where public.tarifas.versao < excluded.versao;   -- versão antiga chegando atrasada não sobrescreve

        -- eco da tabela salva no site (a máquina gravou com a mesma versão)
        update public.tarifas set entregue_maquina_em = now()
         where terminal_id = t.id and origem = 'WEB' and versao = v_versao_tar and entregue_maquina_em is null;

      -- ---------------------------------------------------------------------
      when 'ESTABELECIMENTO_ATUALIZADO' then
        v_doc := privado.exigir_texto(d, 'documento');
        if v_doc !~ '^([0-9]{11}|[0-9]{14})$' then
          raise exception 'documento deve ter só dígitos (11 ou 14)';
        end if;
        perform privado.exigir_texto(d, 'nomeFantasia');

        if v_doc <> (select documento from public.estabelecimentos where id = t.estabelecimento_id) then
          v_erro_regra := 'documento diferente do cadastrado; a máquina não pode trocar o CNPJ';
          v_processado := false;
        elsif not exists (
          select 1
          from public.eventos_recebidos e
          join public.terminais tt on tt.id = e.terminal_id
          where tt.estabelecimento_id = t.estabelecimento_id
            and e.tipo = 'ESTABELECIMENTO_ATUALIZADO'
            and e.processado
            and e.ocorrido_em > v_ocorrido
        ) then
          update public.estabelecimentos
             set nome_fantasia = d ->> 'nomeFantasia',
                 telefone = case when d ? 'telefone' then nullif(d ->> 'telefone', '') else telefone end,
                 endereco = case when d ? 'endereco' then nullif(d ->> 'endereco', '') else endereco end
           where id = t.estabelecimento_id;
        end if;

      -- ---------------------------------------------------------------------
      when 'TERMINAL_STATUS' then
        v_ambiente := d ->> 'ambiente';
        if v_ambiente is not null and v_ambiente not in ('hml', 'prod') then
          raise exception 'ambiente inválido: % (use hml ou prod)', v_ambiente;
        end if;

        if not exists (
          select 1 from public.eventos_recebidos e
          where e.terminal_id = t.id
            and e.tipo = 'TERMINAL_STATUS'
            and e.processado
            and e.ocorrido_em > v_ocorrido
        ) then
          update public.terminais
             set versao_app = coalesce(d ->> 'versaoApp', versao_app),
                 ambiente   = coalesce(v_ambiente, ambiente)
           where id = t.id;
        end if;
      end case;

      update public.eventos_recebidos
         set processado = v_processado, erro = v_erro_regra
       where id = v_id;

      if v_erro_regra is null then
        aceitos := aceitos || to_jsonb(v_id);
      else
        recusados := recusados || jsonb_build_object('id', v_id, 'motivo', v_erro_regra);
      end if;

    exception when others then
      recusados := recusados || jsonb_build_object('id', v_id, 'motivo', sqlerrm);
    end;
  end loop;

  update public.terminais set ultimo_contato_em = now() where id = t.id;

  -- o que o site fez para esta máquina e ela ainda não confirmou (ela confirma mandando o eco)
  v_remotos := jsonb_build_object(
    'entradas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'ticket', e.ticket, 'placa', e.placa, 'tipoVeiculo', e.tipo_veiculo,
               'entradaEm', to_char(e.entrada_em at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
             order by e.entrada_em, e.ticket)
        from public.entradas e
       where e.terminal_id = t.id and e.origem = 'WEB' and e.entregue_maquina_em is null), '[]'::jsonb),
    'saidas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'ticket', s.ticket, 'placa', s.placa, 'tipoVeiculo', s.tipo_veiculo,
               'entradaEm', to_char(s.entrada_em at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
               'saidaEm', to_char(s.saida_em at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
               'valorCentavos', s.valor_centavos, 'forma', s.forma)
             order by s.saida_em, s.ticket)
        from public.saidas s
       where s.terminal_id = t.id and s.origem = 'WEB' and s.entregue_maquina_em is null), '[]'::jsonb),
    'tarifas', (
      select jsonb_build_object('versao', tf.versao, 'configuracao', tf.configuracao)
        from public.tarifas tf
       where tf.terminal_id = t.id and tf.origem = 'WEB' and tf.entregue_maquina_em is null)
  );

  return jsonb_build_object('aceitos', aceitos, 'recusados', recusados, 'remotos', v_remotos);
end
$$;

revoke all on function public.receber_eventos(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.receber_eventos(text, text, jsonb) to service_role;
