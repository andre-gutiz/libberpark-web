// Montagem das planilhas CSV de Relatórios e Movimentações.
import { supabase } from './supabase'
import { dataHoraEmSaoPaulo } from './formatar'
import { montarCsv, reaisCsv } from './csv'
import { diaCurto, type Periodo } from './periodo'
import { FORMAS_A960, FORMAS_EXTERNAS, ROTULO_FORMA, ROTULO_TIPO, type Movimentacao, type Resumo, type Situacao } from './tipos'

/** Texto curto da situação de um ticket: "No pátio", "PIX", "Estornada (Débito)"… */
export function situacaoDoTicket(m: Pick<Movimentacao, 'saida_em' | 'forma' | 'estornada_em'>): string {
  if (!m.saida_em || !m.forma) return 'No pátio'
  if (m.forma === 'SEM_COBRANCA') return 'Sem cobrança'
  const forma = ROTULO_FORMA[m.forma]
  return m.estornada_em ? `Estornada (${forma})` : forma
}

/** Minutos entre entrada e saída, arredondados para cima (igual ao app). */
export function minutosDePermanencia(entradaEm: string, saidaEm: string): number {
  return Math.ceil(Math.max(0, new Date(saidaEm).getTime() - new Date(entradaEm).getTime()) / 60_000)
}

export interface FiltrosMov {
  placa?: string
  ticket?: number | null
  situacao?: Situacao | null
}

/** Uma página de movimentações. */
export async function buscarMovimentacoes(
  estabelecimentoId: string, p: Periodo, f: FiltrosMov, limite: number, deslocamento: number,
): Promise<Movimentacao[]> {
  const { data, error } = await supabase.rpc('movimentacoes', {
    p_estabelecimento: estabelecimentoId,
    p_inicio: p.inicio,
    p_fim: p.fim,
    p_placa: f.placa || null,
    p_ticket: f.ticket ?? null,
    p_situacao: f.situacao ?? null,
    p_limite: limite,
    p_deslocamento: deslocamento,
  })
  if (error) throw error
  return data as Movimentacao[]
}

/** Todas as movimentações do filtro, em páginas de 1000. */
export async function todasAsMovimentacoes(estabelecimentoId: string, p: Periodo, f: FiltrosMov): Promise<Movimentacao[]> {
  const todas: Movimentacao[] = []
  for (;;) {
    const pagina = await buscarMovimentacoes(estabelecimentoId, p, f, 1000, todas.length)
    todas.push(...pagina)
    if (pagina.length < 1000 || todas.length >= (pagina[0]?.total ?? 0)) return todas
  }
}

export function csvMovimentacoes(linhas: Movimentacao[]): string {
  return montarCsv([
    ['Ticket', 'Placa', 'Tipo', 'Entrada', 'Saída', 'Permanência (min)', 'Valor (R$)', 'Situação',
      'Confirmado pelo gerente', 'Estornada em', 'ID da transação', 'Máquina'],
    ...linhas.map((m) => [
      m.ticket,
      m.placa,
      ROTULO_TIPO[m.tipo_veiculo],
      dataHoraCompleta(m.entrada_em),
      m.saida_em ? dataHoraCompleta(m.saida_em) : '',
      m.saida_em ? minutosDePermanencia(m.entrada_em, m.saida_em) : '',
      reaisCsv(m.valor_centavos),
      situacaoDoTicket(m),
      m.confirmado_gerente ? 'Sim' : '',
      m.estornada_em ? dataHoraCompleta(m.estornada_em) : '',
      m.id_transacao ?? '',
      m.terminal,
    ]),
  ])
}

/** Planilha do relatório: totais, por forma e por dia. */
export function csvResumo(r: Resumo, nomeEstab: string): string {
  const linhas: (string | number)[][] = [
    ['Relatório', nomeEstab],
    ['Período', r.inicio === r.fim ? diaCurto(r.inicio) : `${diaCurto(r.inicio)} a ${diaCurto(r.fim)}`],
    [],
    ['Faturamento (R$)', reaisCsv(r.faturamento_centavos)],
    ['Pagamentos recebidos', r.pagamentos_recebidos],
    ['Ticket médio (R$)', reaisCsv(r.ticket_medio_centavos)],
    ['Entradas', r.entradas],
    ['Saídas', r.saidas],
    ['Saídas sem cobrança', r.saidas_sem_cobranca],
    ['Permanência média (min)', r.permanencia_media_minutos ?? ''],
    ['Vendas estornadas', r.estornos],
    ['Valor estornado (R$)', reaisCsv(r.estornado_centavos)],
    ['Confirmados pelo gerente', r.confirmados_gerente],
    ['Valor confirmado pelo gerente (R$)', reaisCsv(r.confirmado_gerente_centavos)],
    [],
    ['Forma', 'Pagamentos', 'Valor (R$)'],
    ...[...FORMAS_A960, ...FORMAS_EXTERNAS.filter((f) => (r.por_forma[f]?.quantidade ?? 0) > 0)]
      .map((f) => [ROTULO_FORMA[f], r.por_forma[f]?.quantidade ?? 0, reaisCsv(r.por_forma[f]?.total_centavos ?? 0)]),
    [],
    ['Dia', 'Pagamentos', 'Faturamento (R$)'],
    ...r.por_dia.map((d) => [diaCurto(d.dia), d.pagamentos, reaisCsv(d.total_centavos)]),
  ]
  if (r.inclui_simulados) linhas.splice(2, 0, ['Atenção', 'inclui pagamentos simulados (teste)'])
  return montarCsv(linhas)
}

function dataHoraCompleta(iso: string): string {
  const d = new Date(iso)
  const ano = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(d)
  const [dm, hm] = dataHoraEmSaoPaulo(d).split(' ')
  return `${dm}/${ano} ${hm}`
}

/** "libberpark-relatorio-2026-11-01-a-2026-11-30.csv" */
export function nomeDoArquivo(tipo: string, p: Periodo): string {
  return `libberpark-${tipo}-${p.inicio === p.fim ? p.inicio : `${p.inicio}-a-${p.fim}`}.csv`
}
