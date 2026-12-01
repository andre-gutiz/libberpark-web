import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { supabase } from '../lib/supabase'
import { useSessao } from '../sessao'
import { Marca } from '../componentes/Marca'
import { Aviso } from '../componentes/Aviso'
import { Campo } from '../componentes/Campo'
import { Rodinha } from '../componentes/Carregando'

/** Página aberta pelo link do e-mail de "esqueci a senha". */
export function NovaSenha() {
  const { sessao } = useSessao()
  const navegar = useNavigate()
  const [senha, setSenha] = useState('')
  const [repetir, setRepetir] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [erroSenha, setErroSenha] = useState<string | null>(null)
  const [erroRepetir, setErroRepetir] = useState<string | null>(null)
  /** true depois de salvar: a sessão do link é encerrada e a pessoa vai para o login. */
  const [salva, setSalva] = useState(false)

  // O Supabase coloca o erro no endereço quando o link expirou ou já foi usado.
  const erroNoLink = new URLSearchParams(window.location.hash.slice(1)).get('error_description')

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    const problemaSenha = !senha ? 'Crie uma senha.' : senha.length < 8 ? `Use pelo menos 8 caracteres (faltam ${8 - senha.length}).` : null
    const problemaRepetir = !problemaSenha && senha !== repetir ? 'As duas senhas não são iguais.' : null
    setErroSenha(problemaSenha)
    setErroRepetir(problemaRepetir)
    if (problemaSenha || problemaRepetir) return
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
    corpo = <Aviso tipo="ok" titulo="Senha salva.">Abrindo o login…</Aviso>
  } else if (sessao === undefined) {
    corpo = <p className="linha-carregando"><Rodinha /> Conferindo o link…</p>
  } else if (!sessao || erroNoLink) {
    corpo = (
      <>
        <Aviso tipo="erro" titulo="Este link não vale mais.">
          Ele expirou ou já foi usado. Peça um novo em "Esqueci a senha".
        </Aviso>
        <Link to="/login" className="botao botao-limao" style={{ textDecoration: 'none' }}>Ir para o login</Link>
      </>
    )
  } else {
    corpo = (
      <form onSubmit={salvar} noValidate style={{ display: 'grid', gap: 16 }}>
        <p>Crie uma senha nova para {sessao.user.email}.</p>
        <Campo
          rotulo="Senha nova" type="password" autoComplete="new-password" dica="Pelo menos 8 caracteres."
          value={senha} erro={erroSenha}
          onChange={(e) => { setSenha(e.target.value); setErroSenha(null) }}
        />
        <Campo
          rotulo="Repita a senha" type="password" autoComplete="new-password"
          value={repetir} erro={erroRepetir}
          onChange={(e) => { setRepetir(e.target.value); setErroRepetir(null) }}
        />
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="botao botao-limao" type="submit" disabled={enviando}>
          {enviando ? <><Rodinha /> Salvando…</> : 'Salvar senha'}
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
