import { describe, expect, it } from 'vitest'
import { targetBar } from './targetBar'

describe('barra com alvo que anda', () => {
  it('até a média: verde, alvo na média', () => {
    expect(targetBar(300, 400, 600)).toMatchObject({ tone: 'ok', mark: 'media', markCents: 400 })
  })
  it('passou da média: laranja, alvo no máximo', () => {
    expect(targetBar(500, 400, 600)).toMatchObject({ tone: 'warn', mark: 'max', markCents: 600 })
  })
  it('passou do máximo: vermelho, novo máximo', () => {
    const b = targetBar(700, 400, 600)
    expect(b).toMatchObject({ tone: 'bad', mark: 'novoMax', markCents: 700 })
    expect(b.fillPct).toBeCloseTo(b.markPct)
  })
  it('escala: o maior valor fica a ~91% da barra; sem histórico não há alvo', () => {
    expect(targetBar(500, 400, 600).markPct).toBeCloseTo(100 / 1.1)
    expect(targetBar(500, null, null)).toMatchObject({ tone: 'ok', mark: null, fillPct: 100 / 1.1 })
    expect(targetBar(0, null, null).fillPct).toBe(0)
  })
})
