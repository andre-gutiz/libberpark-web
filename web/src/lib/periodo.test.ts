import { describe, expect, it } from 'vitest'
import {
  dataValida, diaComSemana, diasEntre, fimDoMes, inicioDoMes, mesPorExtenso, montarPeriodo,
  problemaNoPeriodo, rotuloPeriodo, somarDias, somarMeses,
} from './periodo'
import { montarCsv, reaisCsv } from './csv'

describe('contas com dias', () => {
  it('soma dias atravessando mês e ano', () => {
    expect(somarDias('2026-12-01', -1)).toBe('2026-11-30')
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29')
  })
  it('acha início e fim do mês', () => {
    expect(inicioDoMes('2026-11-17')).toBe('2026-11-01')
    expect(fimDoMes('2026-11-17')).toBe('2026-11-30')
    expect(fimDoMes('2026-02-10')).toBe('2026-02-28')
    expect(fimDoMes('2028-02-10')).toBe('2028-02-29')
    expect(fimDoMes('2026-12-01')).toBe('2026-12-31')
  })
  it('anda de mês em mês', () => {
    expect(somarMeses('2026-03-31', -1)).toBe('2026-02-01')
    expect(somarMeses('2026-12-15', 1)).toBe('2027-01-01')
    expect(somarMeses('2026-01-15', -1)).toBe('2025-12-01')
  })
  it('conta os dias entre duas datas', () => {
    expect(diasEntre('2026-12-01', '2026-12-31')).toBe(30)
    expect(diasEntre('2026-01-01', '2027-01-01')).toBe(365)
  })
  it('valida datas', () => {
    expect(dataValida('2026-02-28')).toBe(true)
    expect(dataValida('2026-02-30')).toBe(false)
    expect(dataValida('01/12/2026')).toBe(false)
    expect(dataValida(null)).toBe(false)
  })
  it('escreve datas', () => {
    expect(mesPorExtenso('2026-03-10')).toBe('março de 2026')
    expect(diaComSemana('2026-12-01')).toBe('01/12 · ter')
  })
})

describe('períodos', () => {
  const hoje = '2026-12-10'
  it('mês corrente termina hoje', () => {
    expect(montarPeriodo('mes', '2026-12-05', '2026-12-05', hoje)).toEqual({ modo: 'mes', inicio: '2026-12-01', fim: '2026-12-10' })
    expect(montarPeriodo('mes', '2026-11-05', '2026-11-05', hoje)).toEqual({ modo: 'mes', inicio: '2026-11-01', fim: '2026-11-30' })
  })
  it('recusa períodos errados', () => {
    expect(problemaNoPeriodo('2026-12-05', '2026-12-01', hoje)).toBe('O fim do período é antes do início.')
    expect(problemaNoPeriodo('2026-12-01', '2026-12-11', hoje)).toBe('O período não pode passar de hoje.')
    expect(problemaNoPeriodo('2025-01-01', '2026-12-01', hoje)).toBe('Escolha no máximo um ano.')
    expect(problemaNoPeriodo('2026-11-01', '2026-11-30', hoje)).toBeNull()
  })
  it('dá nome ao período', () => {
    expect(rotuloPeriodo({ modo: 'dia', inicio: hoje, fim: hoje }, hoje)).toBe('Hoje')
    expect(rotuloPeriodo({ modo: 'dia', inicio: '2026-12-09', fim: '2026-12-09' }, hoje)).toBe('Ontem')
    expect(rotuloPeriodo({ modo: 'dia', inicio: '2026-12-01', fim: '2026-12-01' }, hoje)).toBe('01/12/2026')
    expect(rotuloPeriodo({ modo: 'mes', inicio: '2026-11-01', fim: '2026-11-30' }, hoje)).toBe('novembro de 2026')
    expect(rotuloPeriodo({ modo: 'periodo', inicio: '2026-11-01', fim: '2026-11-15' }, hoje)).toBe('01/11/2026 a 15/11/2026')
  })
})

describe('CSV', () => {
  it('escreve centavos para o Excel', () => {
    expect(reaisCsv(123450)).toBe('1234,50')
    expect(reaisCsv(5)).toBe('0,05')
    expect(reaisCsv(null)).toBe('')
  })
  it('usa ponto e vírgula, BOM e aspas quando precisa', () => {
    const t = montarCsv([['Dia', 'Valor'], ['01/12', '10,00'], ['a;b', 'diz "oi"']])
    expect(t).toBe('﻿Dia;Valor\r\n01/12;10,00\r\n"a;b";"diz ""oi"""\r\n')
  })
})
