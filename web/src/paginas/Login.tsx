import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { supabase } from '../lib/supabase'
import { useSessao } from '../sessao'
import { Marca } from '../componentes/Marca'

/** Traduz os erros mais comuns do Supabase Auth. */
function mensagemDeErro(texto: string): string {
  const t = texto.toLowerCase()
  if (t.includes('invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (t.includes('email not confirmed')) return 'Este e-mail ainda não foi confirmado. Procure o convite na sua caixa de entrada.'
  if (t.includes('rate limit') || t.includes('too many')) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.'
  if (t.includes('failed to fetch') || t.includes('network')) return 'Sem conexão com o servidor. Confira sua internet.'
  return 'Não foi possível entrar. Tente de novo.'
}

export function Login() {
  const { sessao } = useSessao()
  const local = useLocation()
  const senhaAlterada = (local.state as { senhaAlterada?: boolean } | null)?.senhaAlterada === true
  const [modo, setModo] = useState<'entrar' | 'esqueci'>('entrar')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  if (sessao) return <Navigate to="/" replace />

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true); setErro(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
    setEnviando(false)
    if (error) setErro(mensagemDeErro(error.message))
  }

  async function pedirNovaSenha(e: FormEvent) {
    e.preventDefault()
    setEnviando(true); setErro(null); setAviso(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/nova-senha`,
    })
    setEnviando(false)
    // Mesmo se o e-mail não existir, a resposta é a mesma: não contamos quem tem conta.
    if (error && !error.message.toLowerCase().includes('not found')) setErro(mensagemDeErro(error.message))
    else setAviso('Se este e-mail tiver acesso ao painel, você vai receber um link para criar uma senha nova. Confira também o spam.')
  }

  return (
    <main className="tela-login">
      <div className="caixa-login">
        <Marca />
        {modo === 'entrar' ? (
          <form onSubmit={entrar} style={{ display: 'grid', gap: 16 }}>
            <div>
              <h1 style={{ fontSize: 24 }}>Painel do estacionamento</h1>
              <p>Entre com o e-mail cadastrado pela LibberPay.</p>
            </div>
            {senhaAlterada && !erro && (
              <div className="mensagem mensagem-ok" role="status">Senha alterada. Entre com a senha nova.</div>
            )}
            <div className="campo">
              <label htmlFor="email">E-mail</label>
              <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="senha">Senha</label>
              <input id="senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
            </div>
            {erro && <div className="mensagem mensagem-erro" role="alert">{erro}</div>}
            <button className="botao botao-limao" type="submit" disabled={enviando}>
              {enviando ? 'Entrando…' : 'Entrar'}
            </button>
            <button type="button" className="link" onClick={() => { setModo('esqueci'); setErro(null) }}>
              Esqueci a senha
            </button>
          </form>
        ) : (
          <form onSubmit={pedirNovaSenha} style={{ display: 'grid', gap: 16 }}>
            <div>
              <h1 style={{ fontSize: 24 }}>Esqueci a senha</h1>
              <p>Informe seu e-mail. Enviaremos um link para você criar uma senha nova.</p>
            </div>
            <div className="campo">
              <label htmlFor="email2">E-mail</label>
              <input id="email2" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {erro && <div className="mensagem mensagem-erro" role="alert">{erro}</div>}
            {aviso && <div className="mensagem mensagem-ok" role="status">{aviso}</div>}
            <button className="botao botao-limao" type="submit" disabled={enviando}>
              {enviando ? 'Enviando…' : 'Enviar link'}
            </button>
            <button type="button" className="link" onClick={() => { setModo('entrar'); setErro(null); setAviso(null) }}>
              Voltar para o login
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
