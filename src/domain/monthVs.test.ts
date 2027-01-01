import { describe, expect, it } from 'vitest'
import { isEarlyInMonth, monthVsText } from './monthVs'

describe('monthVsText: gastos do mês contra a média', () => {
  it('mês em andamento sem nenhum gasto: não mostra −100%', () => {
    expect(monthVsText({ current: 0, average: 15815 }, true)).toEqual({ kind: 'empty' })
  })
  it('mês passado sem gasto continua comparando (foi mesmo 100% abaixo)', () => {
    expect(monthVsText({ current: 0, average: 15815 }, false)).toEqual({ kind: 'diff', pct: -100, diff: -15815 })
  })
  it('sem média: nada para comparar', () => {
    expect(monthVsText({ current: 5000, average: null }, true)).toEqual({ kind: 'none' })
    expect(monthVsText({ current: 5000, average: 0 }, true)).toEqual({ kind: 'none' })
  })
  it('até 5% = dentro da média; acima disso, % e diferença', () => {
    expect(monthVsText({ current: 10400, average: 10000 }, true)).toEqual({ kind: 'within' })
    expect(monthVsText({ current: 11200, average: 10000 }, true)).toEqual({ kind: 'diff', pct: 12, diff: 1200 })
  })
})

describe('cedo para comparar (opção A do Eduardo, 02/01/27)', () => {
  it('mês em andamento até o dia 5, com gasto: "Cedo para comparar"', () => {
    expect(isEarlyInMonth('2027-01-01', true)).toBe(true)
    expect(isEarlyInMonth('2027-01-05', true)).toBe(true)
    expect(monthVsText({ current: 8990, average: 0 }, true, '2027-01-01')).toEqual({ kind: 'early' })
    expect(monthVsText({ current: 8990, average: 167317 }, true, '2027-01-05')).toEqual({ kind: 'early' })
  })
  it('do dia 6 em diante volta a comparar; mês passado nunca é "cedo"', () => {
    expect(isEarlyInMonth('2027-01-06', true)).toBe(false)
    expect(isEarlyInMonth('2027-01-02', false)).toBe(false)
    expect(monthVsText({ current: 11200, average: 10000 }, true, '2027-01-06')).toEqual({ kind: 'diff', pct: 12, diff: 1200 })
  })
  it('sem nenhum gasto continua "Sem gastos ainda", mesmo no começo', () => {
    expect(monthVsText({ current: 0, average: 15815 }, true, '2027-01-02')).toEqual({ kind: 'empty' })
  })
})
