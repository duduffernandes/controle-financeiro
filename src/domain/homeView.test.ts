import { describe, expect, it } from 'vitest'
import { clampWindow, flowProjection, homeMonth, monthEndVsAverage } from './homeView'

describe('mês escolhido no Início', () => {
  it('sem escolha ou inválido: mês atual, com a data de hoje', () => {
    expect(homeMonth(null, '2026-12-29')).toEqual({ month: '2026-12', ref: '2026-12-29', isCurrent: true })
    expect(homeMonth('2026-13', '2026-12-29')).toEqual({ month: '2026-12', ref: '2026-12-29', isCurrent: true })
    expect(homeMonth('abc', '2026-12-29').isCurrent).toBe(true)
  })
  it('mês passado: a referência é o último dia daquele mês', () => {
    expect(homeMonth('2026-11', '2026-12-29')).toEqual({ month: '2026-11', ref: '2026-11-30', isCurrent: false })
    expect(homeMonth('2024-02', '2026-12-29').ref).toBe('2024-02-29')
  })
  it('mês futuro não tem dados reais: volta para o mês atual', () => {
    expect(homeMonth('2027-01', '2026-12-29')).toEqual({ month: '2026-12', ref: '2026-12-29', isCurrent: true })
  })
})

describe('meses da média', () => {
  it('fica entre 1 e 12 meses, inteiro; o resto vira 3', () => {
    expect(clampWindow(1)).toBe(1)
    expect(clampWindow(12)).toBe(12)
    expect(clampWindow(7)).toBe(7)
    expect(clampWindow(0)).toBe(3)
    expect(clampWindow(13)).toBe(3)
    expect(clampWindow(2.5)).toBe(3)
    expect(clampWindow('6')).toBe(3)
  })
})

describe('saldo de fim de mês contra a média', () => {
  const ends: Record<string, number> = { '2026-11': 100000, '2026-10': 80000, '2026-09': 60000 }
  const valueOf = (m: string) => ends[m] ?? 0
  it('média dos fins de mês anteriores com dados, na janela escolhida', () => {
    const vs = monthEndVsAverage(valueOf, '2026-12', 99000, new Set(['2026-11', '2026-10', '2026-09']), 2)
    expect(vs.average).toBe(90000)
    expect(vs.periods).toBe(2)
    expect(vs.verdict).toBe('above')
  })
  it('meses sem dados ficam fora; sem nenhum, não há média', () => {
    expect(monthEndVsAverage(valueOf, '2026-12', 1, new Set(['2026-10']), 3).average).toBe(80000)
    expect(monthEndVsAverage(valueOf, '2026-12', 1, new Set(), 3).average).toBeNull()
  })
})

describe('saldo projetado do fluxo do mês', () => {
  it('entradas + o que falta entrar − saídas − contas e faturas que faltam', () => {
    expect(flowProjection({ income: 500000, spending: 300000, expectedIncome: 100000, billsDue: 50000, invoicesDue: 200000 })).toBe(50000)
  })
})
