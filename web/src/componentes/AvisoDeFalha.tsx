import { horaEmSaoPaulo } from '../lib/formatar'
import { Aviso } from './Aviso'

/**
 * Quando a leitura falha: sem dados na tela, é um erro; com dados de antes, é só um alerta
 * dizendo de que horas são os números que continuam aparecendo. Sempre com "Tentar de novo".
 */
export function AvisoDeFalha(props: {
  erro: string | null
  temDados: boolean
  lidoEm: Date | null
  carregando: boolean
  aoTentar: () => void
}) {
  if (!props.erro) return null
  const acao = { texto: props.carregando ? 'Tentando…' : 'Tentar de novo', aoClicar: props.aoTentar, desativada: props.carregando }
  if (props.temDados && props.lidoEm) {
    return (
      <Aviso tipo="atencao" titulo="Sem conexão no momento." acao={acao}>
        Mostrando os dados das {horaEmSaoPaulo(props.lidoEm)}. A página tenta de novo sozinha.
      </Aviso>
    )
  }
  return (
    <Aviso tipo="erro" titulo={props.erro} acao={acao}>
      Confira a internet. Se continuar, avise a LibberPay.
    </Aviso>
  )
}
