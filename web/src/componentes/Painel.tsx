// Moldura das telas logadas: menu na lateral esquerda (no celular, abre pelo botão ☰),
// escolha do estabelecimento, conta e "Sair".
import { useEffect, useState } from 'react'
import { Navigate, NavLink, Outlet, ScrollRestoration, useOutletContext } from 'react-router'
import { supabase } from '../lib/supabase'
import type { Estabelecimento } from '../lib/tipos'
import { useSessao } from '../sessao'
import { Marca } from './Marca'
import { Aviso, IconeAviso } from './Aviso'
import { EsqueletoResumo, TelaCarregando } from './Carregando'
import { Icone, type NomeIcone } from './Icone'

const CHAVE_ESCOLHA = 'libberpark.estabelecimento'

/** Itens do menu, na ordem do contrato. */
const MENU: { para: string; texto: string; icone: NomeIcone }[] = [
  { para: '/', texto: 'Visão geral', icone: 'inicio' },
  { para: '/patio', texto: 'Pátio agora', icone: 'patio' },
  { para: '/movimentacoes', texto: 'Movimentações', icone: 'movimentacoes' },
  { para: '/relatorios', texto: 'Relatórios', icone: 'relatorios' },
  { para: '/terminais', texto: 'Terminais', icone: 'terminais' },
]

function lerEscolha(): string | null {
  try { return localStorage.getItem(CHAVE_ESCOLHA) } catch { return null }
}
function gravarEscolha(id: string) {
  try { localStorage.setItem(CHAVE_ESCOLHA, id) } catch { /* sem armazenamento: tudo bem */ }
}

export function Painel() {
  const { sessao, recuperandoSenha } = useSessao()
  const [lista, setLista] = useState<Estabelecimento[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [escolhido, setEscolhido] = useState<string | null>(lerEscolha)
  const [menuAberto, setMenuAberto] = useState(false)
  const fecharMenu = () => setMenuAberto(false)

  const userId = sessao?.user.id
  useEffect(() => {
    if (!userId) return
    let ativo = true
    supabase
      .from('estabelecimentos')
      .select('id, nome_fantasia, documento, telefone, endereco')
      .order('nome_fantasia')
      .then(({ data, error }) => {
        if (!ativo) return
        if (error) setErro('Confira sua internet e tente de novo.')
        else setLista(data)
      })
    return () => { ativo = false }
  }, [userId])

  // No celular, o menu fecha ao escolher uma tela (onClick dos itens) e com a tecla Esc.
  useEffect(() => {
    if (!menuAberto) return
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuAberto(false) }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [menuAberto])

  if (sessao === undefined) return <TelaCarregando />
  if (!sessao) return <Navigate to="/login" replace />
  if (recuperandoSenha) return <Navigate to="/nova-senha" replace />

  const atual = lista?.find((e) => e.id === escolhido) ?? lista?.[0] ?? null
  const email = sessao.user.email ?? ''

  return (
    <div className="app">
      {/* Barra do topo: só no celular e tablet */}
      <header className="topo-movel">
        <button
          type="button" className="botao-icone" onClick={() => setMenuAberto(true)}
          aria-label="Abrir menu" aria-expanded={menuAberto} aria-controls="menu-lateral"
        >
          <Icone nome="menu" tamanho={22} />
        </button>
        <Marca />
        <span className="topo-movel-estab">{atual?.nome_fantasia}</span>
      </header>

      <div className={`lateral-fundo${menuAberto ? ' aberto' : ''}`} onClick={() => setMenuAberto(false)} aria-hidden="true" />

      <aside id="menu-lateral" className={`lateral${menuAberto ? ' aberta' : ''}`} aria-label="Menu do painel">
        <div className="lateral-topo">
          <Marca />
          <button type="button" className="botao-icone lateral-fechar" onClick={() => setMenuAberto(false)} aria-label="Fechar menu">
            <Icone nome="fechar" />
          </button>
        </div>

        {lista && lista.length > 0 && (
          <div className="lateral-estab">
            <span className="lateral-rotulo">Estabelecimento</span>
            {lista.length > 1 ? (
              <select
                className="seletor"
                aria-label="Estabelecimento"
                value={atual?.id}
                onChange={(e) => { setEscolhido(e.target.value); gravarEscolha(e.target.value) }}
              >
                {lista.map((e) => <option key={e.id} value={e.id}>{e.nome_fantasia}</option>)}
              </select>
            ) : (
              <div className="lateral-estab-nome"><Icone nome="predio" tamanho={18} />{atual?.nome_fantasia}</div>
            )}
          </div>
        )}

        <nav className="lateral-menu" aria-label="Telas do painel">
          {MENU.map((m) => (
            <NavLink key={m.para} to={m.para} end={m.para === '/'} className="lateral-item" onClick={fecharMenu}>
              <Icone nome={m.icone} />
              <span>{m.texto}</span>
            </NavLink>
          ))}
          <div className="lateral-separador" />
          <NavLink to="/configuracoes" className="lateral-item" onClick={fecharMenu}>
            <Icone nome="configuracoes" />
            <span>Configurações</span>
          </NavLink>
        </nav>

        <div className="lateral-conta">
          <span className="avatar" aria-hidden="true">{email.slice(0, 1).toUpperCase()}</span>
          <span className="lateral-email" title={email}>{email}</span>
          <button type="button" className="botao-icone" onClick={() => supabase.auth.signOut()} aria-label="Sair" title="Sair">
            <Icone nome="sair" />
          </button>
        </div>
      </aside>

      {/* Ao trocar de tela, começa do topo (e "voltar" retorna onde estava). */}
      <ScrollRestoration />
      <div className="principal">
        {erro ? (
          <div className="conteudo">
            <Aviso tipo="erro" titulo="Não foi possível abrir o painel." acao={{ texto: 'Tentar de novo', aoClicar: () => window.location.reload() }}>
              {erro}
            </Aviso>
          </div>
        ) : lista === null ? (
          <div className="conteudo"><EsqueletoResumo /></div>
        ) : atual === null ? (
          <div className="conteudo">
            <div className="cartao vazio">
              <span className="vazio-icone"><IconeAviso tipo="info" /></span>
              <h2>Nenhum estacionamento liberado</h2>
              <p>O login {email} ainda não tem acesso a nenhum estacionamento. Fale com a LibberPay.</p>
            </div>
          </div>
        ) : (
          // key: ao trocar de estabelecimento a tela recomeça do zero (sem mostrar números do anterior)
          <Outlet key={atual.id} context={atual satisfies Estabelecimento} />
        )}
      </div>
    </div>
  )
}

/** Estabelecimento escolhido no menu, para as telas dentro do painel. */
export function useEstabelecimento() {
  return useOutletContext<Estabelecimento>()
}
