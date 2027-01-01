import { describe, expect, it } from 'vitest'
import { versionLabel, shouldShowUpdate } from './version'
import { CHANGELOG } from './changelog'

describe('versão do app', () => {
  it('data de Brasília + código curto', () => {
    // 02:30 UTC do dia 3 ainda é dia 2 em Brasília
    expect(versionLabel('2027-01-03T02:30:00Z', '73c9fac1f0999c6df44bf786a85a5eff620f31b3')).toBe('2027.01.02 · 73c9fac')
  })
  it('sem código (build local) mostra só a data', () => {
    expect(versionLabel('2027-01-02T15:00:00Z', '')).toBe('2027.01.02')
  })
})

describe('aviso de atualização', () => {
  it('primeira vez no aparelho: não avisa (só guarda)', () => {
    expect(shouldShowUpdate(null, '2027.01.02 · aaaaaaa')).toBe(false)
  })
  it('mesma versão: não avisa', () => {
    expect(shouldShowUpdate('2027.01.02 · aaaaaaa', '2027.01.02 · aaaaaaa')).toBe(false)
  })
  it('versão nova: avisa uma vez', () => {
    expect(shouldShowUpdate('2027.01.01 · bbbbbbb', '2027.01.02 · aaaaaaa')).toBe(true)
  })
})

describe('o que mudou', () => {
  it('da mais nova para a mais antiga, datas válidas e sem itens vazios', () => {
    expect(CHANGELOG.length).toBeGreaterThan(0)
    const dates = CHANGELOG.map((c) => c.date)
    expect([...dates].sort().reverse()).toEqual(dates)
    for (const c of CHANGELOG) {
      expect(c.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(c.items.length).toBeGreaterThan(0)
      for (const i of c.items) expect(i.trim().length).toBeGreaterThan(0)
    }
  })
})
