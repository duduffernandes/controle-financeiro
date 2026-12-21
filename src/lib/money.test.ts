import { describe, expect, it } from 'vitest'
import { formatCents, parseBRLToCents } from './money'

describe('formatCents', () => {
  it.each([
    [0, 'R$ 0,00'],
    [5, 'R$ 0,05'],
    [123456, 'R$ 1.234,56'],
    [100000000, 'R$ 1.000.000,00'],
    [-4200, '-R$ 42,00'],
  ])('%i -> %s', (cents, text) => expect(formatCents(cents)).toBe(text))

  it('recusa valores que não são centavos inteiros', () => {
    expect(() => formatCents(10.5)).toThrow()
    expect(() => formatCents(Number.NaN)).toThrow()
  })
})

describe('parseBRLToCents', () => {
  it.each([
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['1234,5', 123450],
    ['R$ 10', 1000],
    ['0,01', 1],
    ['-42,00', -4200],
    ['0,1', 10],
  ])('%s -> %i', (text, cents) => expect(parseBRLToCents(text)).toBe(cents))

  it.each(['', 'abc', '1,234', '12.34', '1.23,45', '1,2,3'])('recusa "%s"', (text) =>
    expect(parseBRLToCents(text)).toBeNull(),
  )

  it('não sofre erro de ponto flutuante', () => {
    expect(parseBRLToCents('0,29')).toBe(29)
    expect(parseBRLToCents('1,15')).toBe(115)
  })
})
