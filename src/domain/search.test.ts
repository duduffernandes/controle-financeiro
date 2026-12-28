import { describe, expect, it } from 'vitest'
import { matchesQuery, parseAmountQuery } from './search'

describe('busca por valor', () => {
  it('entende valores digitados', () => {
    expect(parseAmountQuery('150')).toEqual({ cents: 15000, exact: false })
    expect(parseAmountQuery('150,90')).toEqual({ cents: 15090, exact: true })
    expect(parseAmountQuery('R$ 150,90')).toEqual({ cents: 15090, exact: true })
    expect(parseAmountQuery('1.234,56')).toEqual({ cents: 123456, exact: true })
    expect(parseAmountQuery('150,9')).toEqual({ cents: 15090, exact: true })
    expect(parseAmountQuery('mercado')).toBeNull()
    expect(parseAmountQuery('')).toBeNull()
  })
  it('"150" acha de R$ 150,00 a R$ 150,99; "150,90" só o exato', () => {
    const t = (cents: number, description = 'Loja') => ({ description, amountCents: cents })
    expect(matchesQuery(t(15000), '150')).toBe(true)
    expect(matchesQuery(t(15099), '150')).toBe(true)
    expect(matchesQuery(t(15100), '150')).toBe(false)
    expect(matchesQuery(t(15090), '150,90')).toBe(true)
    expect(matchesQuery(t(15091), '150,90')).toBe(false)
  })
  it('texto continua buscando na descrição; número no nome também conta', () => {
    expect(matchesQuery({ description: 'Mercado Exemplo', amountCents: 100 }, 'merc')).toBe(true)
    expect(matchesQuery({ description: 'Posto 99', amountCents: 100 }, '99')).toBe(true)
    expect(matchesQuery({ description: 'Padaria', amountCents: 100 }, 'merc')).toBe(false)
    expect(matchesQuery({ description: 'Padaria', amountCents: 100 }, '')).toBe(true)
  })
})
