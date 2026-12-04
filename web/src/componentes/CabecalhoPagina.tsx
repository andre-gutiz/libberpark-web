import type { ReactNode } from 'react'
import { dataHoraEmSaoPaulo, horaEmSaoPaulo } from '../lib/formatar'
import { BarraProgresso, Rodinha } from './Carregando'

/**
 * Título da tela e o "atualizado até": uma máquina sem internet pode estar atrasada,
 * então toda tela mostra até quando chegaram dados (último contato de qualquer máquina).
 */
export function CabecalhoPagina(props: {
  titulo: string
  sub?: ReactNode
  ultimoContato?: string
  lidoEm: Date | null
  carregando: boolean
  aoAtualizar: () => void
  /** Botões extras da tela (ex.: "Dar entrada"), ao lado do Atualizar. */
  acoes?: ReactNode
}) {
  return (
    <div className="cabecalho">
      {/* Barrinha no topo enquanto os dados são relidos (a tela continua mostrando os anteriores). */}
      <BarraProgresso ativa={props.carregando && props.lidoEm !== null} />
      <div>
        <h1>{props.titulo}</h1>
        {props.sub && <div className="sub">{props.sub}</div>}
      </div>
      <div className="atualizacao">
        <span>
          {props.ultimoContato ? `Dados recebidos até ${dataHoraEmSaoPaulo(props.ultimoContato)}` : 'Nenhuma máquina enviou dados ainda'}
          {props.lidoEm && <><br />Página atualizada às {horaEmSaoPaulo(props.lidoEm)}</>}
        </span>
        {props.acoes}
        <button className="botao botao-leve" onClick={props.aoAtualizar} disabled={props.carregando}>
          {props.carregando ? <><Rodinha /> Atualizando…</> : (
            <>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
              Atualizar
            </>
          )}
        </button>
      </div>
    </div>
  )
}
