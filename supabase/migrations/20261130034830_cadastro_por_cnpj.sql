-- W3 · Migration 5: cadastro de cliente novo pelo serial + CNPJ
--
-- Fluxo (ver docs/cadastro-de-cliente.md):
--   1. cadastrar_terminal('serial', 'CNPJ')  -> cria o estabelecimento se o CNPJ for novo,
--                                               liga a máquina a ele e devolve a chave
--   2. a máquina envia ESTABELECIMENTO_ATUALIZADO -> nome, telefone e endereço vêm dela
--   3. liberar_acesso('email', 'CNPJ')       -> o dono passa a ver o painel do estacionamento
--
-- A máquina nunca escolhe a que estabelecimento pertence: isso é decidido aqui,
-- por quem cadastra. Se ela mandar outro CNPJ, o evento é recusado (migration 4).

drop function privado.cadastrar_terminal(uuid, text, text, text);

create function privado.cadastrar_terminal(
  p_serial    text,
  p_documento text,                 -- CNPJ ou CPF; pode colar com pontos e traços
  p_apelido   text default null,
  p_ambiente  text default 'hml'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc   text := regexp_replace(coalesce(p_documento, ''), '[^0-9]', '', 'g');
  v_estab uuid;
  v_chave text := privado.gerar_chave();
begin
  if v_doc !~ '^([0-9]{11}|[0-9]{14})$' then
    raise exception 'documento inválido: % (CNPJ com 14 dígitos ou CPF com 11)', p_documento;
  end if;

  -- CNPJ novo: cria com nome provisório; a máquina manda o nome real no primeiro envio
  insert into public.estabelecimentos (documento, nome_fantasia)
  values (v_doc, 'Aguardando dados da máquina')
  on conflict (documento) do nothing;

  select id into v_estab from public.estabelecimentos where documento = v_doc;

  insert into public.terminais (estabelecimento_id, serial, apelido, chave_hash, ambiente)
  values (v_estab, btrim(p_serial), p_apelido, privado.hash_chave(v_chave), p_ambiente);

  return v_chave;
end
$$;

-- Dá a um login do painel acesso a um estabelecimento.
-- O login precisa existir antes (Authentication -> Users -> Add user).
create function privado.liberar_acesso(
  p_email     text,
  p_documento text,
  p_papel     text default 'dono'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc   text := regexp_replace(coalesce(p_documento, ''), '[^0-9]', '', 'g');
  v_user  uuid;
  v_estab uuid;
  v_nome  text;
begin
  select id into v_user from auth.users where lower(email) = lower(btrim(p_email));
  if v_user is null then
    raise exception 'login % não existe: crie em Authentication -> Users -> Add user', p_email;
  end if;

  select id, nome_fantasia into v_estab, v_nome from public.estabelecimentos where documento = v_doc;
  if v_estab is null then
    raise exception 'estabelecimento % não cadastrado: rode cadastrar_terminal primeiro', p_documento;
  end if;

  insert into public.acessos (user_id, estabelecimento_id, papel)
  values (v_user, v_estab, p_papel)
  on conflict (user_id, estabelecimento_id) do update set papel = excluded.papel;

  return 'acesso liberado: ' || p_email || ' -> ' || v_nome || ' (' || p_papel || ')';
end
$$;

revoke all on function privado.cadastrar_terminal(text, text, text, text) from public, anon, authenticated;
revoke all on function privado.liberar_acesso(text, text, text)          from public, anon, authenticated;
