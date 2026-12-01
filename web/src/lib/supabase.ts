import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

if (!url || !chave) {
  throw new Error('Faltam VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY em web/.env.local (veja web/.env.example).')
}
if (chave.startsWith('sb_secret_') || chave.includes('service_role')) {
  throw new Error('Chave errada: o site só pode usar a chave PUBLICÁVEL, nunca a secreta/service_role.')
}

/** Cliente do Supabase do painel. Só lê; o RLS garante que cada dono veja só o que é dele. */
export const supabase = createClient(url, chave, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})
