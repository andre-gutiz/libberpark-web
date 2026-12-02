import { describe, expect, it } from 'vitest'
import { calcularValor, lerConfiguracao, linhasDa, modeloDa } from './tarifas'

// Exatamente o que a A960 enviou (tabela "por hora com diária máxima").
const daMaquina = {
  versao: 1,
  regras: [
    { faixas: [{ ateMin: 60, valorCentavos: 100 }], veiculo: 'CARRO', adicional: { aCadaMin: 30, valorCentavos: 500 }, teto24hCentavos: 5000, toleranciaSaidaMin: 0, toleranciaEntradaMin: 0 },
    { faixas: [{ ateMin: 60, valorCentavos: 100 }], veiculo: 'MOTO', adicional: { aCadaMin: 30, valorCentavos: 200 }, teto24hCentavos: 2500, toleranciaSaidaMin: 0, toleranciaEntradaMin: 0 },
  ],
}

describe('tabela de preços', () => {
  it('lê o formato do app e reconhece o modelo', () => {
    const regras = lerConfiguracao(daMaquina)!
    expect(regras.map((r) => r.veiculo)).toEqual(['CARRO', 'MOTO'])
    expect(modeloDa(regras[0])).toBe('Por hora com diária máxima')
    expect(linhasDa(regras[0]).map((l) => l.rotulo)).toEqual(['1ª hora', 'A cada 30 min a mais', 'Diária máxima (24 h)', 'Tolerância de entrada'])
  })

  it('recusa o formato antigo dos dados de demonstração', () => {
    expect(lerConfiguracao({ CARRO: { primeiraHora: 1000 }, provisorio: true })).toBeNull()
    expect(lerConfiguracao(null)).toBeNull()
  })

  it('calcula como o app: 1ª hora, frações começadas e teto da diária', () => {
    const carro = lerConfiguracao(daMaquina)![0]
    expect(calcularValor(carro, 60)).toBe(100)
    expect(calcularValor(carro, 61)).toBe(600)          // 1ª hora + 1 fração de 30 min
    expect(calcularValor(carro, 120)).toBe(1100)        // + 2 frações
    expect(calcularValor(carro, 23 * 60)).toBe(5000)    // limitado à diária
    expect(calcularValor(carro, 24 * 60 + 30)).toBe(5100) // 1 diária + 30 min (1ª hora)
  })

  it('valor fixo e tolerância', () => {
    const fixo = lerConfiguracao({ regras: [{ veiculo: 'CARRO', toleranciaEntradaMin: 10, faixas: [{ ateMin: 1440, valorCentavos: 2000 }], adicional: null, teto24hCentavos: 2000 }] })![0]
    expect(modeloDa(fixo)).toBe('Valor fixo')
    expect(calcularValor(fixo, 10)).toBe(0)
    expect(calcularValor(fixo, 11)).toBe(2000)
    expect(calcularValor(fixo, 3000)).toBe(6000)        // 2 diárias + resto
  })
})
