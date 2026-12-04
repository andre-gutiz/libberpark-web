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

// ------------------------------------------------------------------ edição (igual ao ModelosTarifa do app)

export type ModeloEditavel = 'VALOR_FIXO' | 'POR_HORA' | 'HORA_COM_DIARIA'

export const MODELOS: { valor: ModeloEditavel; titulo: string; descricao: string }[] = [
  { valor: 'VALOR_FIXO', titulo: 'Valor fixo', descricao: 'Um valor único, não importa o tempo' },
  { valor: 'POR_HORA', titulo: 'Por hora', descricao: 'Primeira hora e valor por período adicional' },
  { valor: 'HORA_COM_DIARIA', titulo: 'Por hora com diária máxima', descricao: 'Como o por hora, mas nunca passa de um teto em 24 h' },
]

export const PERIODOS_ADICIONAIS = [15, 30, 60]

/** Campos do formulário (centavos e minutos), como CamposTarifa no app. */
export interface CamposTarifa {
  toleranciaMin: number
  valorCentavos: number
  adicionalACadaMin: number
  adicionalCentavos: number
  tetoCentavos: number
}

export const CAMPOS_VAZIOS: CamposTarifa = { toleranciaMin: 0, valorCentavos: 0, adicionalACadaMin: 60, adicionalCentavos: 0, tetoCentavos: 0 }

/** Monta a regra a partir do modelo e dos campos. Lança Error com a mensagem para a tela. */
export function montarRegra(veiculo: TipoVeiculo, modelo: ModeloEditavel, c: CamposTarifa): RegraTarifa {
  if (!(c.toleranciaMin >= 0 && c.toleranciaMin <= 120)) throw new Error('A tolerância precisa estar entre 0 e 120 minutos.')
  if (!(c.valorCentavos > 0)) throw new Error('Informe um valor maior que zero.')
  if (modelo === 'VALOR_FIXO') {
    return {
      veiculo, toleranciaEntradaMin: c.toleranciaMin,
      faixas: [{ ateMin: UM_DIA_MIN, valorCentavos: c.valorCentavos }], adicional: null, teto24hCentavos: c.valorCentavos,
    }
  }
  if (!(c.adicionalCentavos > 0)) throw new Error('Informe o valor do período adicional.')
  if (!PERIODOS_ADICIONAIS.includes(c.adicionalACadaMin)) throw new Error('O período adicional precisa ser de 15, 30 ou 60 minutos.')
  let teto: number | null = null
  if (modelo === 'HORA_COM_DIARIA') {
    if (c.tetoCentavos < c.valorCentavos) throw new Error('A diária máxima não pode ser menor que o valor da 1ª hora.')
    teto = c.tetoCentavos
  }
  return {
    veiculo, toleranciaEntradaMin: c.toleranciaMin,
    faixas: [{ ateMin: UMA_HORA_MIN, valorCentavos: c.valorCentavos }],
    adicional: { aCadaMin: c.adicionalACadaMin, valorCentavos: c.adicionalCentavos },
    teto24hCentavos: teto,
  }
}

/** Abre o formulário preenchido. Null se a regra for personalizada (feita de outro jeito). */
export function identificarRegra(r: RegraTarifa): { modelo: ModeloEditavel; campos: CamposTarifa } | null {
  const m = modeloDa(r)
  const f = r.faixas[0]
  if (m === 'Valor fixo') return { modelo: 'VALOR_FIXO', campos: { ...CAMPOS_VAZIOS, toleranciaMin: r.toleranciaEntradaMin, valorCentavos: f.valorCentavos } }
  if (m === 'Por hora' || m === 'Por hora com diária máxima') {
    return {
      modelo: m === 'Por hora' ? 'POR_HORA' : 'HORA_COM_DIARIA',
      campos: {
        toleranciaMin: r.toleranciaEntradaMin, valorCentavos: f.valorCentavos,
        adicionalACadaMin: r.adicional!.aCadaMin, adicionalCentavos: r.adicional!.valorCentavos,
        tetoCentavos: r.teto24hCentavos ?? 0,
      },
    }
  }
  return null
}

/** Configuração completa no formato do app (ConfiguracaoTarifas.paraJson). */
export function paraConfiguracao(regras: RegraTarifa[]) {
  return {
    versao: 1,
    regras: regras.map((r) => ({
      veiculo: r.veiculo,
      toleranciaEntradaMin: r.toleranciaEntradaMin,
      faixas: r.faixas,
      adicional: r.adicional,
      teto24hCentavos: r.teto24hCentavos,
      toleranciaSaidaMin: 0,
    })),
  }
}

/**
 * Resumo em linguagem simples, para a tela: o preço principal e, menor, o resto.
 * Ex.: "R$ 1,00 na 1ª hora" / "+ R$ 5,00 a cada 30 min · máximo R$ 50,00 por dia".
 */
export function resumoDa(r: RegraTarifa): { principal: string; detalhe: string } {
  const extras: string[] = []
  let principal: string
  const m = modeloDa(r)
  if (m === 'Valor fixo') {
    principal = `${reais(r.faixas[0].valorCentavos)} fixo`
    extras.push('vale por até 24 h')
  } else if (m === 'Por hora' || m === 'Por hora com diária máxima') {
    principal = `${reais(r.faixas[0].valorCentavos)} na 1ª hora`
    extras.push(`+ ${reais(r.adicional!.valorCentavos)} a cada ${r.adicional!.aCadaMin} min`)
    if (r.teto24hCentavos !== null) extras.push(`máximo ${reais(r.teto24hCentavos)} por dia`)
  } else {
    const f = r.faixas[0]
    principal = f ? `${reais(f.valorCentavos)} até ${f.ateMin} min` : 'Tabela personalizada'
    extras.push('tabela personalizada')
  }
  if (r.toleranciaEntradaMin > 0) extras.push(`${r.toleranciaEntradaMin} min grátis`)
  return { principal, detalhe: extras.join(' · ') }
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
