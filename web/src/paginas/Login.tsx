import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { supabase } from '../lib/supabase'
import { useSessao } from '../sessao'
import { Marca } from '../componentes/Marca'
import { Aviso } from '../componentes/Aviso'
import { Campo, problemaNoEmail } from '../componentes/Campo'
import { Rodinha } from '../componentes/Carregando'

/** Traduz os erros mais comuns do Supabase Auth. */
function mensagemDeErro(texto: string): string {
  const t = texto.toLowerCase()
  if (t.includes('invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (t.includes('email not confirmed')) return 'Este e-mail ainda não foi confirmado. Procure o convite na sua caixa de entrada.'
  if (t.includes('rate limit') || t.includes('too many')) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.'
  if (t.includes('failed to fetch') || t.includes('network')) return 'Sem conexão com o servidor. Confira sua internet.'
  return 'Não foi possível entrar. Tente de novo.'
}

type ErrosCampos = { email?: string | null; senha?: string | null }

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
  const [erros, setErros] = useState<ErrosCampos>({})

  if (sessao) return <Navigate to="/" replace />

  function trocarModo(novo: 'entrar' | 'esqueci') {
    setModo(novo); setErro(null); setAviso(null); setErros({})
  }

  async function entrar(e: FormEvent) {
    e.preventDefault()
    const novos: ErrosCampos = { email: problemaNoEmail(email), senha: senha ? null : 'Digite a sua senha.' }
    setErros(novos)
    if (novos.email || novos.senha) return
    setEnviando(true); setErro(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
    setEnviando(false)
    if (error) setErro(mensagemDeErro(error.message))
  }

  async function pedirNovaSenha(e: FormEvent) {
    e.preventDefault()
    const problema = problemaNoEmail(email)
    setErros({ email: problema })
    if (problema) return
    setEnviando(true); setErro(null); setAviso(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/nova-senha`,
    })
    setEnviando(false)
    // Mesmo se o e-mail não existir, a resposta é a mesma: não contamos quem tem conta.
    if (error && !error.message.toLowerCase().includes('not found')) setErro(mensagemDeErro(error.message))
    else setAviso('Se este e-mail tiver acesso ao painel, você vai receber um link para criar uma senha nova. Confira também o spam.')
  }

  // Ao corrigir o campo, o erro dele some na hora.
  function aoDigitarEmail(valor: string) {
    setEmail(valor)
    if (erros.email) setErros((x) => ({ ...x, email: null }))
  }

  return (
    <main className="tela-login">
      <div className="caixa-login">
        <Marca />
        {modo === 'entrar' ? (
          <form onSubmit={entrar} noValidate style={{ display: 'grid', gap: 16 }}>
            <div>
              <h1 style={{ fontSize: 24 }}>Painel do estacionamento</h1>
              <p>Entre com o e-mail cadastrado pela LibberPay.</p>
            </div>
            {senhaAlterada && !erro && <Aviso tipo="ok" titulo="Senha alterada.">Entre com a senha nova.</Aviso>}
            <Campo
              rotulo="E-mail" type="email" inputMode="email" autoComplete="username" placeholder="nome@empresa.com.br"
              value={email} erro={erros.email} onChange={(e) => aoDigitarEmail(e.target.value)}
            />
            <Campo
              rotulo="Senha" type="password" autoComplete="current-password"
              value={senha} erro={erros.senha}
              onChange={(e) => { setSenha(e.target.value); if (erros.senha) setErros((x) => ({ ...x, senha: null })) }}
            />
            {erro && <Aviso tipo="erro">{erro}</Aviso>}
            <button className="botao botao-limao" type="submit" disabled={enviando}>
              {enviando ? <><Rodinha /> Entrando…</> : 'Entrar'}
            </button>
            <button type="button" className="link" onClick={() => trocarModo('esqueci')}>
              Esqueci a senha
            </button>
          </form>
        ) : (
          <form onSubmit={pedirNovaSenha} noValidate style={{ display: 'grid', gap: 16 }}>
            <div>
              <h1 style={{ fontSize: 24 }}>Esqueci a senha</h1>
              <p>Informe seu e-mail. Enviaremos um link para você criar uma senha nova.</p>
            </div>
            <Campo
              rotulo="E-mail" type="email" inputMode="email" autoComplete="username" placeholder="nome@empresa.com.br"
              value={email} erro={erros.email} onChange={(e) => aoDigitarEmail(e.target.value)}
            />
            {erro && <Aviso tipo="erro">{erro}</Aviso>}
            {aviso && <Aviso tipo="ok" titulo="Pedido enviado.">{aviso}</Aviso>}
            <button className="botao botao-limao" type="submit" disabled={enviando}>
              {enviando ? <><Rodinha /> Enviando…</> : 'Enviar link'}
            </button>
            <button type="button" className="link" onClick={() => trocarModo('entrar')}>
              Voltar para o login
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
