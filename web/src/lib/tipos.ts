// Formato dos dados que o painel lê do banco.

export type FormaPaga = 'DEBITO' | 'CREDITO' | 'PIX'

export const ROTULO_FORMA: Record<FormaPaga, string> = {
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
  PIX: 'PIX',
}

/** O que a função resumo_periodo devolve (mesmos campos do ResumoCaixa do app). */
export interface Resumo {
  inicio: string
  fim: string
  faturamento_centavos: number
  pagamentos_recebidos: number
  saidas: number
  saidas_sem_cobranca: number
  por_forma: Record<FormaPaga, { quantidade: number; total_centavos: number }>
  ticket_medio_centavos: number | null
  permanencia_media_minutos: number | null
  entradas: number
  no_patio_agora: number
  entradas_por_hora: number[]
  hora_maior_movimento: number | null
  inclui_simulados: boolean
  estornos: number
  estornado_centavos: number
  confirmados_gerente: number
  confirmado_gerente_centavos: number
  por_dia: { dia: string; pagamentos: number; total_centavos: number }[]
}

export interface Estabelecimento {
  id: string
  nome_fantasia: string
  documento: string
}

export interface Terminal {
  id: string
  serial: string
  apelido: string | null
  ambiente: 'hml' | 'prod'
  versao_app: string | null
  ultimo_contato_em: string | null
  ativo: boolean
}
