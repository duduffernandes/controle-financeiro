import { describe, expect, it } from 'vitest'
import { averageOf, compareMonths } from './compare'

describe('comparar dois meses', () => {
  const a = new Map<string | null, number>([['mer', 88000], ['trans', 99000], ['mor', 150000], ['lazer', 0]])
  const b = new Map<string | null, number>([['mer', 115000], ['trans', 62000], ['mor', 150000], ['pres', 45000]])
  const r = compareMonths(a, b)
  it('linhas da maior alta para a maior queda; some quem é zero nos dois', () => {
    expect(r.rows.map((x) => x.id)).toEqual(['pres', 'mer', 'mor', 'trans'])
    expect(r.rows[0]).toEqual({ id: 'pres', a: 0, b: 45000, diff: 45000 })
  })
  it('totais, quantas subiram e desceram, e o que mais mudou', () => {
    expect(r.totalA).toBe(337000)
    expect(r.totalB).toBe(372000)
    expect(r.diff).toBe(35000)
    expect(r.up).toBe(2)
    expect(r.down).toBe(1)
    expect(r.biggestUp?.id).toBe('pres')
    expect(r.biggestDown?.id).toBe('trans')
  })
  it('sem diferença: nada subiu nem desceu', () => {
    const s = compareMonths(new Map([['x', 10]]), new Map([['x', 10]]))
    expect([s.up, s.down, s.biggestUp, s.biggestDown]).toEqual([0, 0, null, null])
  })
})

describe('média de vários meses', () => {
  it('média por categoria, arredondada; categoria que falta num mês conta zero', () => {
    const m = averageOf([new Map([['x', 100], ['y', 1]]), new Map([['x', 201]])])
    expect(m.get('x')).toBe(151)
    expect(m.get('y')).toBe(1)
  })
  it('lista vazia: mapa vazio', () => {
    expect(averageOf([]).size).toBe(0)
  })
})
