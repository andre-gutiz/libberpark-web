import { describe, expect, it } from 'vitest'
import { calcularValor, identificarRegra, lerConfiguracao, linhasDa, modeloDa, montarRegra, paraConfiguracao, resumoDa } from './tarifas'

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

  it('resume a regra em linguagem simples', () => {
    const [carro, moto] = lerConfiguracao(daMaquina)!
    expect(resumoDa(carro)).toEqual({ principal: 'R$ 1,00 na 1ª hora', detalhe: '+ R$ 5,00 a cada 30 min · máximo R$ 50,00 por dia' })
    expect(resumoDa({ ...moto, toleranciaEntradaMin: 10, teto24hCentavos: null }).detalhe).toBe('+ R$ 2,00 a cada 30 min · 10 min grátis')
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

  it('monta e reabre a regra como o app (ModelosTarifa)', () => {
    const c = { toleranciaMin: 10, valorCentavos: 1200, adicionalACadaMin: 30, adicionalCentavos: 500, tetoCentavos: 6000 }
    const r = montarRegra('CARRO', 'HORA_COM_DIARIA', c)
    expect(r).toEqual({ veiculo: 'CARRO', toleranciaEntradaMin: 10, faixas: [{ ateMin: 60, valorCentavos: 1200 }], adicional: { aCadaMin: 30, valorCentavos: 500 }, teto24hCentavos: 6000 })
    expect(identificarRegra(r)).toEqual({ modelo: 'HORA_COM_DIARIA', campos: c })
    const fixo = montarRegra('MOTO', 'VALOR_FIXO', { ...c, valorCentavos: 800 })
    expect(identificarRegra(fixo)?.modelo).toBe('VALOR_FIXO')
    expect(() => montarRegra('CARRO', 'HORA_COM_DIARIA', { ...c, tetoCentavos: 100 })).toThrow('diária máxima')
    expect(() => montarRegra('CARRO', 'POR_HORA', { ...c, adicionalACadaMin: 20 })).toThrow('15, 30 ou 60')
    expect(() => montarRegra('CARRO', 'VALOR_FIXO', { ...c, valorCentavos: 0 })).toThrow('maior que zero')
    // a configuração sai no formato que o banco (e a máquina) aceitam
    expect(lerConfiguracao(paraConfiguracao([r, fixo]))).toEqual([r, fixo])
  })

  it('valor fixo e tolerância', () => {
    const fixo = lerConfiguracao({ regras: [{ veiculo: 'CARRO', toleranciaEntradaMin: 10, faixas: [{ ateMin: 1440, valorCentavos: 2000 }], adicional: null, teto24hCentavos: 2000 }] })![0]
    expect(modeloDa(fixo)).toBe('Valor fixo')
    expect(calcularValor(fixo, 10)).toBe(0)
    expect(calcularValor(fixo, 11)).toBe(2000)
    expect(calcularValor(fixo, 3000)).toBe(6000)        // 2 diárias + resto
  })
})
