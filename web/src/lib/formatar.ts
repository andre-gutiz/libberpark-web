// Formatação e datas do painel. Dinheiro sempre chega em centavos (inteiro);
// "hoje" é sempre o dia em São Paulo, não o do computador de quem olha.

export const FUSO = 'America/Sao_Paulo'

/** 123450 → "R$ 1.234,50". Usa só inteiros: nada de arredondamento de float. */
export function reais(centavos: number): string {
  const negativo = centavos < 0
  const abs = Math.abs(Math.trunc(centavos))
  const inteiro = Math.floor(abs / 100)
  const resto = abs % 100
  const milhar = inteiro.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${negativo ? '-' : ''}R$ ${milhar},${resto.toString().padStart(2, '0')}`
}

/** Data (AAAA-MM-DD) de um instante no fuso de São Paulo. */
export function diaEmSaoPaulo(instante: Date = new Date()): string {
  // en-CA formata como AAAA-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(instante)
}

/** "2026-12-01" → "terça, 1 de dezembro". */
export function diaPorExtenso(dia: string): string {
  // meio-dia UTC evita cair no dia anterior por causa do fuso
  const d = new Date(`${dia}T12:00:00Z`)
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
  }).format(d)
}

/** Hora em São Paulo, "14:05". */
export function horaEmSaoPaulo(iso: string | Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO, hour: '2-digit', minute: '2-digit',
  }).format(typeof iso === 'string' ? new Date(iso) : iso)
}

/** "01/12 14:05" em São Paulo. */
export function dataHoraEmSaoPaulo(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  const data = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit' }).format(d)
  return `${data} ${horaEmSaoPaulo(d)}`
}

/** Igual ao app (formatarPermanencia): "45 min", "3 h 25 min", "1 dia 2 h 5 min". */
export function permanencia(minutos: number): string {
  const dias = Math.floor(minutos / 1440)
  const horas = Math.floor((minutos % 1440) / 60)
  const mins = minutos % 60
  const partes: string[] = []
  if (dias > 0) partes.push(dias === 1 ? '1 dia' : `${dias} dias`)
  if (horas > 0) partes.push(`${horas} h`)
  if (mins > 0) partes.push(`${mins} min`)
  return partes.length === 0 ? '0 min' : partes.join(' ')
}

/** Quanto tempo se passou: "agora", "há 5 min", "há 2 h", "há 3 dias". */
export function haQuantoTempo(iso: string, agora: Date = new Date()): string {
  const min = Math.floor((agora.getTime() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.floor(h / 24)
  return d === 1 ? 'há 1 dia' : `há ${d} dias`
}

/** Plural simples: plural(3, 'saída', 'saídas') → "3 saídas". */
export function plural(n: number, um: string, varios: string): string {
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`
}
