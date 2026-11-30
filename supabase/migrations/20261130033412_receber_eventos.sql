-- W2 · Migration 4: cadastro de terminal e processamento dos eventos da máquina
--
-- Quem chama o quê:
--   privado.cadastrar_terminal / trocar_chave_terminal -> você, no SQL Editor (nunca o site)
--   public.receber_eventos                             -> só a Edge Function receber-eventos (service_role)
--
-- Decisões (aprovadas em 30/11/2026):
--   * saída que chega sem a entrada também cria a entrada (com os dados que ela repete)
--   * estorno que chega antes da saída fica pendente e é aplicado quando a saída chegar
--   * a máquina não pode trocar o CNPJ do estabelecimento

-- ===========================================================================
-- 1. Chave do terminal
-- ===========================================================================

-- 32 bytes aleatórios em base64 "de URL" (43 caracteres, sem + / =)
create function privado.gerar_chave()
returns text
language sql
volatile
set search_path = ''
as $$
  select rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=')
$$;

-- "Impressão digital" da chave. Para chave longa e aleatória, SHA-256 basta.
create function privado.hash_chave(p_chave text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(p_chave, 'sha256'), 'hex')
$$;

-- Cadastra uma máquina e devolve a chave UMA vez (guarde-a no app; o banco só fica com o hash)
create function privado.cadastrar_terminal(
  p_estabelecimento_id uuid,
  p_serial             text,
  p_apelido            text default null,
  p_ambiente           text default 'hml'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chave text := privado.gerar_chave();
begin
  insert into public.terminais (estabelecimento_id, serial, apelido, chave_hash, ambiente)
  values (p_estabelecimento_id, btrim(p_serial), p_apelido, privado.hash_chave(v_chave), p_ambiente);
  return v_chave;
end
$$;

-- Gera uma chave nova para uma máquina (a antiga para de funcionar na hora)
create function privado.trocar_chave_terminal(p_serial text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chave text := privado.gerar_chave();
begin
  update public.terminais set chave_hash = privado.hash_chave(v_chave) where serial = p_serial;
  if not found then
    raise exception 'terminal % não existe', p_serial;
  end if;
  return v_chave;
end
$$;

-- ===========================================================================
-- 2. Validação dos campos (mensagens em português voltam no "motivo" do recusado)
-- ===========================================================================

create function privado.exigir_texto(d jsonb, campo text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(d -> campo) is distinct from 'string' or btrim(d ->> campo) = '' then
    raise exception 'campo % ausente ou não é texto', campo;
  end if;
  return d ->> campo;
end
$$;

create function privado.exigir_inteiro(d jsonb, campo text)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(d -> campo) is distinct from 'number' or (d ->> campo) !~ '^-?[0-9]{1,18}$' then
    raise exception 'campo % deve ser número inteiro', campo;
  end if;
  return (d ->> campo)::bigint;
end
$$;

create function privado.exigir_horario_utc(d jsonb, campo text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v text := privado.exigir_texto(d, campo);
begin
  if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z$' then
    raise exception 'campo % deve ser horário UTC, ex.: 2026-11-29T18:05:31Z', campo;
  end if;
  return v::timestamptz;
end
$$;

create function privado.exigir_placa(d jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(d -> 'placa') is distinct from 'string' then
    raise exception 'campo placa ausente ou não é texto';
  end if;
  if (d ->> 'placa') !~ '^[A-Z0-9]*$' then
    raise exception 'placa deve estar normalizada (maiúsculas, sem traço): %', d ->> 'placa';
  end if;
  return d ->> 'placa';
end
$$;

create function privado.exigir_tipo_veiculo(d jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := privado.exigir_texto(d, 'tipoVeiculo');
begin
  if v not in ('CARRO', 'MOTO', 'UTILITARIO') then
    raise exception 'tipoVeiculo inválido: % (use CARRO, MOTO ou UTILITARIO)', v;
  end if;
  return v;
end
$$;

-- ===========================================================================
-- 3. Recebe um lote de eventos de uma máquina
--    Devolve {"aceitos": [...], "recusados": [{"id", "motivo"}]}
--    ou {"erro": "..."} quando o lote inteiro é recusado.
-- ===========================================================================
create function public.receber_eventos(p_serial text, p_chave text, p_eventos jsonb)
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
begin
  -- quem está enviando?
  select * into t from public.terminais where serial = p_serial;
  if not found or t.chave_hash <> privado.hash_chave(coalesce(p_chave, '')) then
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
        if v_forma not in ('DEBITO', 'CREDITO', 'PIX', 'SEM_COBRANCA') then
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

        insert into public.saidas (id, estabelecimento_id, terminal_id, ticket, placa, tipo_veiculo,
                                   entrada_em, saida_em, valor_centavos, forma, id_transacao, confirmado_gerente)
        values (v_id, t.estabelecimento_id, t.id, v_ticket, v_placa, v_veiculo,
                v_entrada, v_saida, v_valor, v_forma, v_tid, v_confirmado)
        on conflict do nothing;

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

        insert into public.tarifas (terminal_id, estabelecimento_id, versao, configuracao)
        values (t.id, t.estabelecimento_id, v_versao_tar, d -> 'configuracao')
        on conflict (terminal_id) do update
          set versao = excluded.versao,
              configuracao = excluded.configuracao,
              recebido_em = now()
          where public.tarifas.versao < excluded.versao;   -- versão antiga chegando atrasada não sobrescreve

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

  return jsonb_build_object('aceitos', aceitos, 'recusados', recusados);
end
$$;

-- ===========================================================================
-- 4. Permissões: só o servidor chama receber_eventos; o resto, só você (postgres)
-- ===========================================================================
revoke all on function public.receber_eventos(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.receber_eventos(text, text, jsonb) to service_role;

revoke all on function privado.gerar_chave()                              from public, anon, authenticated;
revoke all on function privado.hash_chave(text)                           from public, anon, authenticated;
revoke all on function privado.cadastrar_terminal(uuid, text, text, text) from public, anon, authenticated;
revoke all on function privado.trocar_chave_terminal(text)                from public, anon, authenticated;
revoke all on function privado.exigir_texto(jsonb, text)                  from public, anon, authenticated;
revoke all on function privado.exigir_inteiro(jsonb, text)                from public, anon, authenticated;
revoke all on function privado.exigir_horario_utc(jsonb, text)            from public, anon, authenticated;
revoke all on function privado.exigir_placa(jsonb)                        from public, anon, authenticated;
revoke all on function privado.exigir_tipo_veiculo(jsonb)                 from public, anon, authenticated;

-- índice para achar estornos pendentes quando a saída chega
create index eventos_estornos_pendentes_idx
  on public.eventos_recebidos (terminal_id, (dados ->> 'idTransacao'))
  where tipo = 'VENDA_ESTORNADA' and not processado and erro is null;
