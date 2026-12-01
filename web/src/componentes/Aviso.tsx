// Avisos do painel: na própria tela (Aviso) e flutuantes que somem sozinhos (useAvisos).
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export type TipoAviso = 'erro' | 'ok' | 'atencao' | 'info'

/** Ícones desenhados (não emoji), na cor do aviso. */
export function IconeAviso({ tipo }: { tipo: TipoAviso }) {
  const comum = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  switch (tipo) {
    case 'ok':
      return <svg {...comum}><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.6 2.5L16 9.5" /></svg>
    case 'erro':
      return <svg {...comum}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>
    case 'atencao':
      return <svg {...comum}><path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z" /><path d="M12 9.5v4M12 17h.01" /></svg>
    default:
      return <svg {...comum}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5h.01" /></svg>
  }
}

/** Aviso dentro da tela, com ícone, título opcional e um botão de ação (ex.: "Tentar de novo"). */
export function Aviso(props: {
  tipo: TipoAviso
  titulo?: string
  children?: ReactNode
  acao?: { texto: string; aoClicar: () => void; desativada?: boolean }
}) {
  const urgente = props.tipo === 'erro'
  return (
    <div className={`aviso aviso-${props.tipo}`} role={urgente ? 'alert' : 'status'}>
      <span className="aviso-icone"><IconeAviso tipo={props.tipo} /></span>
      <div className="aviso-texto">
        {props.titulo && <strong>{props.titulo}</strong>}
        {props.children && <div>{props.children}</div>}
      </div>
      {props.acao && (
        <button type="button" className="aviso-acao" onClick={props.acao.aoClicar} disabled={props.acao.desativada}>
          {props.acao.texto}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- avisos flutuantes

type AvisoFlutuante = { id: number; tipo: TipoAviso; texto: string; saindo?: boolean }
type Mostrar = (tipo: TipoAviso, texto: string) => void

const ContextoAvisos = createContext<Mostrar>(() => {})

const DURACAO_MS = 5000
const SAIDA_MS = 200

export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<AvisoFlutuante[]>([])
  const proximo = useRef(1)

  const fechar = useCallback((id: number) => {
    setAvisos((lista) => lista.map((a) => (a.id === id ? { ...a, saindo: true } : a)))
    window.setTimeout(() => setAvisos((lista) => lista.filter((a) => a.id !== id)), SAIDA_MS)
  }, [])

  const mostrar = useCallback<Mostrar>((tipo, texto) => {
    const id = proximo.current++
    // No máximo 3 na tela: o mais antigo sai.
    setAvisos((lista) => [...lista.slice(-2), { id, tipo, texto }])
  }, [])

  return (
    <ContextoAvisos.Provider value={mostrar}>
      {children}
      <div className="avisos-flutuantes" aria-live="polite" aria-relevant="additions">
        {avisos.map((a) => <Flutuante key={a.id} aviso={a} aoFechar={() => fechar(a.id)} />)}
      </div>
    </ContextoAvisos.Provider>
  )
}

function Flutuante({ aviso, aoFechar }: { aviso: AvisoFlutuante; aoFechar: () => void }) {
  const [pausado, setPausado] = useState(false)
  useEffect(() => {
    if (pausado || aviso.saindo) return
    const t = window.setTimeout(aoFechar, aviso.tipo === 'erro' ? DURACAO_MS * 1.6 : DURACAO_MS)
    return () => window.clearTimeout(t)
  }, [pausado, aviso.saindo, aviso.tipo, aoFechar])

  return (
    <div
      className={`flutuante aviso-${aviso.tipo}${aviso.saindo ? ' saindo' : ''}`}
      role={aviso.tipo === 'erro' ? 'alert' : 'status'}
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={() => setPausado(false)}
    >
      <span className="aviso-icone"><IconeAviso tipo={aviso.tipo} /></span>
      <span className="aviso-texto">{aviso.texto}</span>
      <button type="button" className="flutuante-fechar" onClick={aoFechar} aria-label="Fechar aviso">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
  )
}

/** Mostra um aviso flutuante: avisos('ok', 'Arquivo baixado.'). */
// eslint-disable-next-line react-refresh/only-export-components
export function useAvisos(): Mostrar {
  return useContext(ContextoAvisos)
}
