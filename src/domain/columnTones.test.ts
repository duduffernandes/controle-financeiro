import { describe, expect, it } from 'vitest'
import { columnTones } from './columnTones'

const m = (key: string, cents: number | null) => ({ key, cents })

describe('columnTones', () => {
  it('verde até a média, laranja acima, vermelho no maior mês acima da média', () => {
    const r = columnTones([m('a', 2000), m('b', 3500), m('c', 5000), m('d', 3000)], 3000)
    expect(r.tones).toEqual({ a: 'ok', b: 'warn', c: 'bad', d: 'ok' })
    expect(r.maxCents).toBe(5000)
  })
  it('meses sem dados ficam sem cor', () => {
    expect(columnTones([m('a', null), m('b', 1000)], 1500).tones).toEqual({ b: 'ok' })
  })
  it('sem média: tudo sem cor e sem máximo', () => {
    const r = columnTones([m('a', 1000)], null)
    expect(r.tones).toEqual({})
    expect(r.maxCents).toBeNull()
  })
  it('maior mês dentro da média fica verde e não vira máximo', () => {
    const r = columnTones([m('a', 1000), m('b', 1200)], 1500)
    expect(r.tones).toEqual({ a: 'ok', b: 'ok' })
    expect(r.maxCents).toBeNull()
  })
  it('empate no maior: os dois vermelhos', () => {
    expect(columnTones([m('a', 4000), m('b', 4000), m('c', 1000)], 3000).tones).toEqual({ a: 'bad', b: 'bad', c: 'ok' })
  })
})
