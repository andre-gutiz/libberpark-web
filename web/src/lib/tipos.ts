// Formato dos dados que o painel lê do banco.

/** Formas pagas: as três da A960 e as três de fora dela (registradas pelo site). */
export type FormaPaga = 'DEBITO' | 'CREDITO' | 'PIX' | 'DINHEIRO' | 'CARTAO_EXTERNO' | 'PIX_EXTERNO'

export const ROTULO_FORMA: Record<FormaPaga, string> = {
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
  PIX: 'PIX',
  DINHEIRO: 'Dinheiro',
  CARTAO_EXTERNO: 'Cartão (outra máquina)',
  PIX_EXTERNO: 'PIX (outra máquina)',
}

/** Formas que aparecem sempre no resumo (as da A960); as de fora só quando houver movimento. */
export const FORMAS_A960: FormaPaga[] = ['DEBITO', 'CREDITO', 'PIX']
export const FORMAS_EXTERNAS: FormaPaga[] = ['DINHEIRO', 'CARTAO_EXTERNO', 'PIX_EXTERNO']

/** O que o site pode marcar ao dar saída. */
export type FormaSite = 'DINHEIRO' | 'CARTAO_EXTERNO' | 'PIX_EXTERNO' | 'SEM_COBRANCA'

/** O que a função resumo_periodo devolve (mesmos campos do ResumoCaixa do app). */
export interface Resumo {
  inicio: string
  fim: string
  faturamento_centavos: number
  pagamentos_recebidos: number
  saidas: number
  saidas_sem_cobranca: number
  /** As formas de fora da A960 podem faltar se o banco for antigo. */
  por_forma: Partial<Record<FormaPaga, { quantidade: number; total_centavos: number }>> &
    Record<'DEBITO' | 'CREDITO' | 'PIX', { quantidade: number; total_centavos: number }>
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

export type TipoVeiculo = 'CARRO' | 'MOTO' | 'UTILITARIO'

export const ROTULO_TIPO: Record<TipoVeiculo, string> = {
  CARRO: 'Carro',
  MOTO: 'Moto',
  UTILITARIO: 'Utilitário',
}

/** Uma linha de patio_agora. */
export interface VeiculoNoPatio {
  id: string
  ticket: number
  placa: string
  tipo_veiculo: TipoVeiculo
  entrada_em: string
  terminal_id: string
  terminal: string
}

/** Uma linha de movimentacoes: o ticket com a saída, se já saiu. */
export interface Movimentacao {
  id: string
  terminal: string
  ticket: number
  placa: string
  tipo_veiculo: TipoVeiculo
  entrada_em: string
  saida_em: string | null
  valor_centavos: number | null
  forma: FormaPaga | 'SEM_COBRANCA' | null
  id_transacao: string | null
  confirmado_gerente: boolean | null
  estornada_em: string | null
  total: number
}

/** Filtro de situação da tela Movimentações (o mesmo nome que a função do banco aceita). */
export type Situacao = FormaPaga | 'SEM_COBRANCA' | 'ESTORNADA' | 'CONFIRMADA_GERENTE' | 'NO_PATIO'

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  PIX: 'PIX',
  CREDITO: 'Crédito',
  DEBITO: 'Débito',
  DINHEIRO: 'Dinheiro',
  CARTAO_EXTERNO: 'Cartão (outra máquina)',
  PIX_EXTERNO: 'PIX (outra máquina)',
  SEM_COBRANCA: 'Sem cobrança',
  ESTORNADA: 'Estornadas',
  CONFIRMADA_GERENTE: 'Confirmadas pelo gerente',
  NO_PATIO: 'Ainda no pátio',
}

export interface Estabelecimento {
  id: string
  nome_fantasia: string
  documento: string
  /** Vêm da máquina (carga da LibberPay); podem estar vazios. */
  telefone?: string | null
  endereco?: string | null
}

export interface Terminal {
  id: string
  serial: string
  apelido: string | null
  ambiente: 'hml' | 'prod'
  versao_app: string | null
  ultimo_contato_em: string | null
  ativo: boolean
  criado_em?: string
  /** Máquina virtual "Site" (estacionamento sem A960). */
  virtual?: boolean
}

/** Aviso para o dono conferir (ex.: saída em duplicidade). */
export interface AvisoDono {
  id: number
  tipo: 'SAIDA_DUPLICADA'
  mensagem: string
  criado_em: string
}
