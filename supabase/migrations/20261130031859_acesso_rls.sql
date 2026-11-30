-- W1 · Migration 2: quem pode fazer o quê
--
-- Papéis (roles) do Supabase:
--   anon          = visitante sem login          -> não vê nada
--   authenticated = dono logado no painel        -> só LÊ, e só o que é do(s) estabelecimento(s) dele
--   service_role  = a função receber-eventos     -> lê e grava (usa a chave mestra, que nunca sai do servidor)
--
-- O projeto foi criado com "Grant API access to new tables automatically" DESLIGADO,
-- então nada é liberado sozinho: tudo o que o site pode fazer está escrito aqui.

-- ---------------------------------------------------------------------------
-- 1. Começa do zero: tira qualquer permissão do site (inclui TRUNCATE, que o RLS não cobre)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Servidor (função receber-eventos): ler e gravar
--    O service_role ignora o RLS, mas ainda precisa da permissão da tabela.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on all tables in schema public to service_role;

-- ---------------------------------------------------------------------------
-- 3. Dono logado: só leitura
-- ---------------------------------------------------------------------------
grant select on public.estabelecimentos, public.acessos, public.entradas,
                public.saidas, public.tarifas
  to authenticated;

-- terminais: todas as colunas MENOS chave_hash
grant select (id, estabelecimento_id, serial, apelido, ambiente, versao_app,
              ultimo_contato_em, ativo, criado_em)
  on public.terminais to authenticated;

-- eventos_recebidos: nenhuma permissão para o site (registro interno)

-- ---------------------------------------------------------------------------
-- 4. Função auxiliar: "quais estabelecimentos o usuário logado pode ver?"
--    Fica no esquema "privado", que não é exposto na API do site.
--    É SECURITY DEFINER (roda com o dono da função) para ler "acessos" sem
--    cair na própria regra RLS de "acessos" (evita um laço infinito).
-- ---------------------------------------------------------------------------
create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to authenticated;

create function privado.meus_estabelecimentos()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.estabelecimento_id
  from public.acessos a
  where a.user_id = (select auth.uid())
$$;

revoke all on function privado.meus_estabelecimentos() from public, anon;
grant execute on function privado.meus_estabelecimentos() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Regras por linha (policies). Só existem regras de SELECT:
--    sem regra de INSERT/UPDATE/DELETE, o site não consegue escrever nada.
-- ---------------------------------------------------------------------------
create policy "dono le seus estabelecimentos"
  on public.estabelecimentos for select to authenticated
  using (id in (select privado.meus_estabelecimentos()));

create policy "dono le os proprios acessos"
  on public.acessos for select to authenticated
  using (user_id = (select auth.uid()));

create policy "dono le terminais do seu estabelecimento"
  on public.terminais for select to authenticated
  using (estabelecimento_id in (select privado.meus_estabelecimentos()));

create policy "dono le entradas do seu estabelecimento"
  on public.entradas for select to authenticated
  using (estabelecimento_id in (select privado.meus_estabelecimentos()));

create policy "dono le saidas do seu estabelecimento"
  on public.saidas for select to authenticated
  using (estabelecimento_id in (select privado.meus_estabelecimentos()));

create policy "dono le tarifas do seu estabelecimento"
  on public.tarifas for select to authenticated
  using (estabelecimento_id in (select privado.meus_estabelecimentos()));

-- eventos_recebidos: sem policy de propósito (o aviso "RLS sem policy" dela é esperado)

-- ---------------------------------------------------------------------------
-- 6. Aviso do advisor: a função rls_auto_enable() (criada pelo Supabase ao marcar
--    "Enable RLS on new tables automatically") podia ser chamada pelo site.
--    Tirar essa permissão não desliga o gatilho automático.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;
