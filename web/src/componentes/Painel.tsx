// Moldura das telas logadas: barra do topo, escolha do estabelecimento e "Sair".
import { useEffect, useState } from 'react'
import { Navigate, NavLink, Outlet, useOutletContext } from 'react-router'
import { supabase } from '../lib/supabase'
import type { Estabelecimento } from '../lib/tipos'
import { useSessao } from '../sessao'
import { Marca } from './Marca'
import { Aviso, IconeAviso } from './Aviso'
import { EsqueletoResumo, TelaCarregando } from './Carregando'

const CHAVE_ESCOLHA = 'libberpark.estabelecimento'

/** Itens do menu, na ordem do contrato. */
const MENU = [
  { para: '/', texto: 'Visão geral' },
  { para: '/patio', texto: 'Pátio agora' },
  { para: '/movimentacoes', texto: 'Movimentações' },
  { para: '/relatorios', texto: 'Relatórios' },
  { para: '/terminais', texto: 'Terminais' },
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

  const userId = sessao?.user.id
  useEffect(() => {
    if (!userId) return
    let ativo = true
    supabase
      .from('estabelecimentos')
      .select('id, nome_fantasia, documento')
      .order('nome_fantasia')
      .then(({ data, error }) => {
        if (!ativo) return
        if (error) setErro('Confira sua internet e tente de novo.')
        else setLista(data)
      })
    return () => { ativo = false }
  }, [userId])

  if (sessao === undefined) return <TelaCarregando />
  if (!sessao) return <Navigate to="/login" replace />
  if (recuperandoSenha) return <Navigate to="/nova-senha" replace />

  const atual = lista?.find((e) => e.id === escolhido) ?? lista?.[0] ?? null

  return (
    <>
      <header className="topo">
        <div className="topo-dentro">
          <Marca />
          <div className="topo-estab">
            {lista && lista.length > 1 ? (
              <select
                className="seletor"
                aria-label="Estabelecimento"
                value={atual?.id}
                onChange={(e) => { setEscolhido(e.target.value); gravarEscolha(e.target.value) }}
              >
                {lista.map((e) => <option key={e.id} value={e.id}>{e.nome_fantasia}</option>)}
              </select>
            ) : (
              atual?.nome_fantasia
            )}
          </div>
          <button className="botao botao-leve" onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
        <nav className="menu" aria-label="Telas do painel">
          <div className="menu-dentro">
            {MENU.map((m) => (
              <NavLink key={m.para} to={m.para} end={m.para === '/'} className="menu-item">
                {m.texto}
              </NavLink>
            ))}
          </div>
        </nav>
      </header>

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
            <p>O login {sessao.user.email} ainda não tem acesso a nenhum estacionamento. Fale com a LibberPay.</p>
          </div>
        </div>
      ) : (
        // key: ao trocar de estabelecimento a tela recomeça do zero (sem mostrar números do anterior)
        <Outlet key={atual.id} context={atual satisfies Estabelecimento} />
      )}
    </>
  )
}

/** Estabelecimento escolhido no topo, para as telas dentro do painel. */
export function useEstabelecimento() {
  return useOutletContext<Estabelecimento>()
}
