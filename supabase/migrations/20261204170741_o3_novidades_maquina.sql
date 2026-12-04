-- O3 · "Tem algo do site para mim?" — pergunta leve que a máquina faz a cada 15 segundos.
--
-- Por que não usar a receber-eventos: cada chamada de Edge Function conta na cota mensal do
-- plano grátis; esta função é chamada direto no banco (API REST), que não tem essa cota.
-- Só LÊ: não grava nada, nem o "último contato" (isso continua com o envio normal).
--
-- Devolve quantas coisas o site fez para esta máquina que ela ainda não confirmou
-- (entradas, baixas e tabela). Chave errada ou máquina desativada: null.
-- Quando o número é maior que zero, a máquina faz o envio normal e recebe tudo em "remotos".

create function public.novidades_maquina(p_serial text, p_chave text)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t public.terminais%rowtype;
begin
  select * into t from public.terminais where serial = p_serial;
  if not found or t.virtual or not t.ativo
     or t.chave_hash <> privado.hash_chave(coalesce(p_chave, '')) then
    return null;
  end if;
  return (select count(*) from public.entradas
           where terminal_id = t.id and origem = 'WEB' and entregue_maquina_em is null)
       + (select count(*) from public.saidas
           where terminal_id = t.id and origem = 'WEB' and entregue_maquina_em is null)
       + (select count(*) from public.tarifas
           where terminal_id = t.id and origem = 'WEB' and entregue_maquina_em is null);
end
$$;

comment on function public.novidades_maquina(text, text) is
  'Quantas ações do site esperam a máquina (entradas, baixas, tabela). Confere serial + chave. Só leitura.';

-- A máquina não tem login: chama como "anon" (com a chave pública do projeto) e se identifica
-- pelo serial + chave do terminal, conferidos aqui dentro.
revoke all on function public.novidades_maquina(text, text) from public;
grant execute on function public.novidades_maquina(text, text) to anon, authenticated, service_role;
