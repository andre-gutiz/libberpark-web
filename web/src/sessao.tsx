// Guarda quem está logado e avisa o resto do site quando isso muda.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

interface EstadoSessao {
  /** undefined = ainda carregando; null = ninguém logado */
  sessao: Session | null | undefined
  /** true quando a pessoa chegou pelo link de "esqueci a senha" */
  recuperandoSenha: boolean
}

const Contexto = createContext<EstadoSessao>({ sessao: undefined, recuperandoSenha: false })

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined)
  const [recuperandoSenha, setRecuperandoSenha] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSessao(data.session))
    const { data } = supabase.auth.onAuthStateChange((evento, nova) => {
      if (evento === 'PASSWORD_RECOVERY') setRecuperandoSenha(true)
      if (evento === 'SIGNED_OUT') setRecuperandoSenha(false)
      setSessao(nova)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  return <Contexto.Provider value={{ sessao, recuperandoSenha }}>{children}</Contexto.Provider>
}

export function useSessao() {
  return useContext(Contexto)
}
