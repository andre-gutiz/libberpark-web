import type { ReactNode } from 'react'
import { dataHoraEmSaoPaulo, horaEmSaoPaulo } from '../lib/formatar'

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
}) {
  return (
    <div className="cabecalho">
      <div>
        <h1>{props.titulo}</h1>
        {props.sub && <div className="sub">{props.sub}</div>}
      </div>
      <div className="atualizacao">
        <span>
          {props.ultimoContato ? `Dados recebidos até ${dataHoraEmSaoPaulo(props.ultimoContato)}` : 'Nenhuma máquina enviou dados ainda'}
          {props.lidoEm && <><br />Página atualizada às {horaEmSaoPaulo(props.lidoEm)}</>}
        </span>
        <button className="botao botao-leve" onClick={props.aoAtualizar} disabled={props.carregando}>
          {props.carregando ? 'Atualizando…' : 'Atualizar'}
        </button>
      </div>
    </div>
  )
}
