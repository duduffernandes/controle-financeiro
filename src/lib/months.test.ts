import { describe, expect, it } from 'vitest'
import { monthLabel, monthOf, shiftMonth, shortMonth } from './months'

describe('meses', () => {
  it('vira o ano', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })
  it('rótulo', () => expect(monthLabel('2026-03')).toBe('Março de 2026'))
  it('mês de uma data', () => expect(monthOf('2026-03-31')).toBe('2026-03'))
})

describe('shortMonth', () => {
  it('mês curto com o ano em 2 dígitos', () => {
    expect(shortMonth('2027-01')).toBe('Jan/27')
    expect(shortMonth('2026-03')).toBe('Mar/26')
  })
})
