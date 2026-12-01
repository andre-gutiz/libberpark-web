import { describe, expect, it } from 'vitest'
import { diaEmSaoPaulo, diaPorExtenso, haQuantoTempo, horaEmSaoPaulo, permanencia, plural, reais } from './formatar'

describe('reais', () => {
  it('formata centavos sem erro de arredondamento', () => {
    expect(reais(0)).toBe('R$ 0,00')
    expect(reais(5)).toBe('R$ 0,05')
    expect(reais(1988)).toBe('R$ 19,88')
    expect(reais(123450)).toBe('R$ 1.234,50')
    expect(reais(6800000)).toBe('R$ 68.000,00')
    expect(reais(123456789)).toBe('R$ 1.234.567,89')
    expect(reais(-1500)).toBe('-R$ 15,00')
  })
})

describe('diaEmSaoPaulo', () => {
  it('usa o dia de São Paulo, não o de UTC', () => {
    // 02:30 UTC do dia 11 ainda é 23:30 do dia 10 em São Paulo
    expect(diaEmSaoPaulo(new Date('2026-06-11T02:30:00Z'))).toBe('2026-06-10')
    // 03:00 UTC já é meia-noite do dia 11
    expect(diaEmSaoPaulo(new Date('2026-06-11T03:00:00Z'))).toBe('2026-06-11')
    expect(diaEmSaoPaulo(new Date('2026-12-31T23:59:00-03:00'))).toBe('2026-12-31')
    expect(diaEmSaoPaulo(new Date('2027-01-01T00:00:00-03:00'))).toBe('2027-01-01')
  })
})

describe('horários', () => {
  it('mostra a hora de São Paulo', () => {
    expect(horaEmSaoPaulo('2026-06-10T13:05:00Z')).toBe('10:05')
  })
  it('escreve o dia por extenso sem pular de dia', () => {
    expect(diaPorExtenso('2026-12-01')).toBe('terça-feira, 1 de dezembro')
  })
})

describe('permanencia (igual ao app)', () => {
  it('formata minutos', () => {
    expect(permanencia(0)).toBe('0 min')
    expect(permanencia(45)).toBe('45 min')
    expect(permanencia(205)).toBe('3 h 25 min')
    expect(permanencia(120)).toBe('2 h')
    expect(permanencia(1440 + 125)).toBe('1 dia 2 h 5 min')
    expect(permanencia(2880)).toBe('2 dias')
  })
})

describe('haQuantoTempo', () => {
  const agora = new Date('2026-12-01T15:00:00Z')
  it('resume o tempo desde o último contato', () => {
    expect(haQuantoTempo('2026-12-01T14:59:30Z', agora)).toBe('agora')
    expect(haQuantoTempo('2026-12-01T14:55:00Z', agora)).toBe('há 5 min')
    expect(haQuantoTempo('2026-12-01T12:00:00Z', agora)).toBe('há 3 h')
    expect(haQuantoTempo('2026-11-30T15:00:00Z', agora)).toBe('há 1 dia')
    expect(haQuantoTempo('2026-11-28T15:00:00Z', agora)).toBe('há 3 dias')
  })
})

describe('plural', () => {
  it('escolhe singular ou plural', () => {
    expect(plural(1, 'saída', 'saídas')).toBe('1 saída')
    expect(plural(0, 'saída', 'saídas')).toBe('0 saídas')
    expect(plural(3421, 'pagamento', 'pagamentos')).toBe('3.421 pagamentos')
  })
})
