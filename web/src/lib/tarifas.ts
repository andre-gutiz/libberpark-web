// Tabela de preços no formato que o app envia (ConfiguracaoTarifas.paraJson) e a mesma
// conta do app (CalculadoraTarifa.kt), para o painel mostrar e simular valores.
import { reais } from './formatar'
import type { TipoVeiculo } from './tipos'

export interface Faixa { ateMin: number; valorCentavos: number }
export interface Adicional { aCadaMin: number; valorCentavos: number }
export interface RegraTarifa {
  veiculo: TipoVeiculo
  toleranciaEntradaMin: number
  faixas: Faixa[]
  adicional: Adicional | null
  teto24hCentavos: number | null
}

const UM_DIA_MIN = 24 * 60
const UMA_HORA_MIN = 60
const VEICULOS: TipoVeiculo[] = ['CARRO', 'MOTO', 'UTILITARIO']

const inteiro = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null)

/** Lê a configuração recebida da máquina. Null se não estiver no formato do app (ex.: dados de demonstração antigos). */
export function lerConfiguracao(conf: unknown): RegraTarifa[] | null {
  if (!conf || typeof conf !== 'object' || !Array.isArray((conf as { regras?: unknown }).regras)) return null
  const regras: RegraTarifa[] = []
  for (const r of (conf as { regras: unknown[] }).regras) {
    if (!r || typeof r !== 'object') return null
    const o = r as Record<string, unknown>
    if (!VEICULOS.includes(o.veiculo as TipoVeiculo)) return null
    const faixas = Array.isArray(o.faixas) ? o.faixas : []
    const lidas: Faixa[] = []
    for (const f of faixas) {
      const ate = inteiro((f as Faixa)?.ateMin), valor = inteiro((f as Faixa)?.valorCentavos)
      if (ate === null || valor === null) return null
      lidas.push({ ateMin: ate, valorCentavos: valor })
    }
    const a = o.adicional as Adicional | null | undefined
    const adicional = a && inteiro(a.aCadaMin) && inteiro(a.valorCentavos) !== null
      ? { aCadaMin: a.aCadaMin, valorCentavos: a.valorCentavos } : null
    if (lidas.length === 0 && !adicional) return null
    regras.push({
      veiculo: o.veiculo as TipoVeiculo,
      toleranciaEntradaMin: inteiro(o.toleranciaEntradaMin) ?? 0,
      faixas: lidas,
      adicional,
      teto24hCentavos: inteiro(o.teto24hCentavos),
    })
  }
  return regras.sort((x, y) => VEICULOS.indexOf(x.veiculo) - VEICULOS.indexOf(y.veiculo))
}

export type Modelo = 'Valor fixo' | 'Por hora' | 'Por hora com diária máxima' | 'Personalizada'

/** Mesmo critério de ModelosTarifa.identificar no app. */
export function modeloDa(r: RegraTarifa): Modelo {
  const f = r.faixas.length === 1 ? r.faixas[0] : null
  if (f && f.ateMin === UM_DIA_MIN && !r.adicional && r.teto24hCentavos === f.valorCentavos) return 'Valor fixo'
  if (f && f.ateMin === UMA_HORA_MIN && r.adicional) return r.teto24hCentavos === null ? 'Por hora' : 'Por hora com diária máxima'
  return 'Personalizada'
}

/** Linhas para mostrar a regra, como a lista de tabelas do app. */
export function linhasDa(r: RegraTarifa): { rotulo: string; valor: string }[] {
  const linhas: { rotulo: string; valor: string }[] = []
  if (modeloDa(r) === 'Valor fixo') {
    linhas.push({ rotulo: 'Valor único', valor: reais(r.faixas[0].valorCentavos) })
  } else {
    for (const f of r.faixas) {
      linhas.push({ rotulo: f.ateMin === UMA_HORA_MIN ? '1ª hora' : `Até ${f.ateMin} min`, valor: reais(f.valorCentavos) })
    }
    if (r.adicional) linhas.push({ rotulo: `A cada ${r.adicional.aCadaMin} min a mais`, valor: reais(r.adicional.valorCentavos) })
    if (r.teto24hCentavos !== null) linhas.push({ rotulo: 'Diária máxima (24 h)', valor: reais(r.teto24hCentavos) })
  }
  linhas.push({ rotulo: 'Tolerância de entrada', valor: r.toleranciaEntradaMin > 0 ? `${r.toleranciaEntradaMin} min grátis` : 'sem tolerância' })
  return linhas
}

/** Valor de um período de até 24 h (faixas + adicional). */
function valorDoPeriodo(r: RegraTarifa, minutos: number): number {
  const faixa = r.faixas.find((f) => minutos <= f.ateMin)
  if (faixa) return faixa.valorCentavos
  const ultima = r.faixas[r.faixas.length - 1]
  let valor = 0
  let restantes = minutos
  if (ultima) { valor = ultima.valorCentavos; restantes -= ultima.ateMin }
  if (!r.adicional) return valor
  const fracoes = Math.ceil(restantes / r.adicional.aCadaMin)
  return valor + fracoes * r.adicional.valorCentavos
}

/** Mesma conta do CalculadoraTarifa.calcular do app, a partir dos minutos já arredondados para cima. */
export function calcularValor(r: RegraTarifa, minutos: number): number {
  if (minutos <= r.toleranciaEntradaMin) return 0
  const teto = r.teto24hCentavos
  if (teto === null) return valorDoPeriodo(r, minutos)
  const dias = Math.floor(minutos / UM_DIA_MIN)
  const resto = minutos % UM_DIA_MIN
  let soma = dias * teto
  if (resto > 0) soma += Math.min(valorDoPeriodo(r, resto), teto)
  return soma
}
