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

describe('busca por categoria, origem e tipo', () => {
  const base = { description: 'Loja Exemplo', amountCents: 1000 }
  it('acha pela categoria e pelo grupo, sem ligar para acento e maiúsculas', () => {
    expect(matchesQuery({ ...base, categoryLabel: 'Transporte › Combustível' }, 'transporte')).toBe(true)
    expect(matchesQuery({ ...base, categoryLabel: 'Transporte › Combustível' }, 'COMBUSTIVEL')).toBe(true)
    expect(matchesQuery({ ...base, categoryLabel: 'Saúde' }, 'saude')).toBe(true)
    expect(matchesQuery({ ...base, categoryLabel: 'Mercado' }, 'transporte')).toBe(false)
  })
  it('"sem categoria" acha só os que não têm categoria', () => {
    expect(matchesQuery({ ...base, uncategorized: true, categoryLabel: 'Sem categoria' }, 'sem categoria')).toBe(true)
    expect(matchesQuery({ ...base, uncategorized: false, categoryLabel: 'Mercado' }, 'sem categoria')).toBe(false)
  })
  it('acha pelo cartão ou conta, pelo tipo e por "casa"', () => {
    expect(matchesQuery({ ...base, sourceName: 'Visa Exemplo' }, 'visa')).toBe(true)
    expect(matchesQuery({ ...base, kindLabel: 'Transferência' }, 'transferencia')).toBe(true)
    expect(matchesQuery({ ...base, household: true }, 'casa')).toBe(true)
    expect(matchesQuery({ ...base, household: false }, 'casa')).toBe(false)
  })
  it('a descrição também ignora acento', () => {
    expect(matchesQuery({ description: 'Padaria São João', amountCents: 1 }, 'sao joao')).toBe(true)
  })
})

describe('busca pelo detalhamento', () => {
  it('acha pelo que a pessoa escreveu no detalhamento, sem mudar a descrição do banco', () => {
    const t = { description: 'LOJA FICTICIA CIDADEBR', detail: 'Presente de aniversário', amountCents: 100 }
    expect(matchesQuery(t, 'aniversario')).toBe(true)
    expect(matchesQuery(t, 'loja')).toBe(true)
    expect(matchesQuery({ ...t, detail: null }, 'aniversario')).toBe(false)
  })
})
