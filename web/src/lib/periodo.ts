// Contas com datas no formato AAAA-MM-DD (dias de calendário, sem fuso).
// "Hoje" vem sempre de diaEmSaoPaulo(), em formatar.ts.

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
  'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

function paraData(dia: string): Date {
  return new Date(`${dia}T00:00:00Z`)
}
function paraTexto(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** somarDias('2026-12-01', -1) → '2026-11-30' */
export function somarDias(dia: string, n: number): string {
  const d = paraData(dia)
  d.setUTCDate(d.getUTCDate() + n)
  return paraTexto(d)
}

/** Diferença em dias: diasEntre('2026-12-01', '2026-12-31') → 30 */
export function diasEntre(inicio: string, fim: string): number {
  return Math.round((paraData(fim).getTime() - paraData(inicio).getTime()) / 86_400_000)
}

export function inicioDoMes(dia: string): string {
  return `${dia.slice(0, 7)}-01`
}

export function fimDoMes(dia: string): string {
  const d = paraData(inicioDoMes(dia))
  d.setUTCMonth(d.getUTCMonth() + 1)
  d.setUTCDate(0)
  return paraTexto(d)
}

/** somarMeses('2026-03-31', -1) → '2026-02-01' (sempre o dia 1 do mês) */
export function somarMeses(dia: string, n: number): string {
  const d = paraData(inicioDoMes(dia))
  d.setUTCMonth(d.getUTCMonth() + n)
  return paraTexto(d)
}

/** '2026-12-01' → '01/12/2026' */
export function diaCurto(dia: string): string {
  const [a, m, d] = dia.split('-')
  return `${d}/${m}/${a}`
}

/** '2026-12-01' → 'dezembro de 2026' */
export function mesPorExtenso(dia: string): string {
  return `${MESES[Number(dia.slice(5, 7)) - 1]} de ${dia.slice(0, 4)}`
}

/** '2026-12-01' → '01/12 · ter' */
export function diaComSemana(dia: string): string {
  const semana = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' })
    .format(paraData(dia)).replace('.', '')
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)} · ${semana}`
}

export function dataValida(dia: string | null | undefined): dia is string {
  return !!dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && paraTexto(paraData(dia)) === dia
}

export type Modo = 'dia' | 'mes' | 'periodo'

export interface Periodo {
  modo: Modo
  inicio: string
  fim: string
}

/** Período escolhido na tela, sempre terminando no máximo em [hoje]. */
export function montarPeriodo(modo: Modo, inicio: string, fim: string, hoje: string): Periodo {
  if (modo === 'dia') return { modo, inicio, fim: inicio }
  if (modo === 'mes') {
    const i = inicioDoMes(inicio)
    const f = fimDoMes(inicio)
    return { modo, inicio: i, fim: f > hoje ? hoje : f }
  }
  return { modo, inicio, fim }
}

/** Erro para mostrar ao escolher um período livre, ou null se estiver certo. */
export function problemaNoPeriodo(inicio: string, fim: string, hoje: string): string | null {
  if (!dataValida(inicio) || !dataValida(fim)) return 'Escolha a data de início e a de fim.'
  if (fim < inicio) return 'O fim do período é antes do início.'
  if (fim > hoje) return 'O período não pode passar de hoje.'
  if (diasEntre(inicio, fim) > 366) return 'Escolha no máximo um ano.'
  return null
}

/** Texto do período: "Hoje", "terça, 1 de dezembro", "dezembro de 2026", "01/11/2026 a 30/11/2026". */
export function rotuloPeriodo(p: Periodo, hoje: string): string {
  if (p.modo === 'dia') return p.inicio === hoje ? 'Hoje' : p.inicio === somarDias(hoje, -1) ? 'Ontem' : diaCurto(p.inicio)
  if (p.modo === 'mes') return mesPorExtenso(p.inicio)
  return p.inicio === p.fim ? diaCurto(p.inicio) : `${diaCurto(p.inicio)} a ${diaCurto(p.fim)}`
}
