import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { supabase } from '../lib/supabase'
import { useSessao } from '../sessao'
import { Marca } from '../componentes/Marca'

/** Página aberta pelo link do e-mail de "esqueci a senha". */
export function NovaSenha() {
  const { sessao } = useSessao()
  const navegar = useNavigate()
  const [senha, setSenha] = useState('')
  const [repetir, setRepetir] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  /** true depois de salvar: a sessão do link é encerrada e a pessoa vai para o login. */
  const [salva, setSalva] = useState(false)

  // O Supabase coloca o erro no endereço quando o link expirou ou já foi usado.
  const erroNoLink = new URLSearchParams(window.location.hash.slice(1)).get('error_description')

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (senha.length < 8) return setErro('Use pelo menos 8 caracteres.')
    if (senha !== repetir) return setErro('As duas senhas não são iguais.')
    setEnviando(true)
    const { error } = await supabase.auth.updateUser({ password: senha })
    setEnviando(false)
    if (error) {
      setErro(error.message.toLowerCase().includes('different from the old')
        ? 'A senha nova precisa ser diferente da anterior.'
        : 'Não foi possível salvar a senha. Peça um link novo e tente de novo.')
      return
    }
    // A sessão aberta pelo link do e-mail só servia para trocar a senha: encerramos
    // e mandamos para o login, onde a pessoa entra com a senha nova.
    setSalva(true)
    await supabase.auth.signOut()
    navegar('/login', { replace: true, state: { senhaAlterada: true } })
  }

  let corpo
  if (salva) {
    corpo = <div className="mensagem mensagem-ok" role="status">Senha salva. Abrindo o login…</div>
  } else if (sessao === undefined) {
    corpo = <p>Conferindo o link…</p>
  } else if (!sessao || erroNoLink) {
    corpo = (
      <>
        <div className="mensagem mensagem-erro" role="alert">
          Este link expirou ou já foi usado. Peça um novo em "Esqueci a senha".
        </div>
        <Link to="/login" className="botao botao-limao" style={{ textDecoration: 'none' }}>Ir para o login</Link>
      </>
    )
  } else {
    corpo = (
      <form onSubmit={salvar} style={{ display: 'grid', gap: 16 }}>
        <p>Crie uma senha nova para {sessao.user.email}.</p>
        <div className="campo">
          <label htmlFor="senha">Senha nova</label>
          <input id="senha" type="password" autoComplete="new-password" required minLength={8} value={senha} onChange={(e) => setSenha(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="repetir">Repita a senha</label>
          <input id="repetir" type="password" autoComplete="new-password" required value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        </div>
        {erro && <div className="mensagem mensagem-erro" role="alert">{erro}</div>}
        <button className="botao botao-limao" type="submit" disabled={enviando}>
          {enviando ? 'Salvando…' : 'Salvar senha'}
        </button>
      </form>
    )
  }

  return (
    <main className="tela-login">
      <div className="caixa-login">
        <Marca />
        <h1 style={{ fontSize: 24 }}>Senha nova</h1>
        {corpo}
      </div>
    </main>
  )
}
