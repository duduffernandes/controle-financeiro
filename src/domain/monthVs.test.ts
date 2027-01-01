import { describe, expect, it } from 'vitest'
import { monthVsText } from './monthVs'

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
