import { describe, expect, it } from 'vitest'
import { suggestBills } from './billSuggest'
import type { Tx } from './types'

const tx = (date: string, amountCents: number, description: string, p: Partial<Tx> = {}): Tx => ({
  id: `${date}${description}${amountCents}`, ownerId: 'u', kind: 'expense', scope: 'personal', date, amountCents, accountId: 'cc', cardId: null,
  transferAccountId: null, direction: null, categoryId: 'cat', description, installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
})
const today = '2026-12-28'

describe('contas fixas encontradas no extrato', () => {
  it('mesma origem em 2 meses, valores parecidos → sugestão com dia e valor do mais recente', () => {
    const s = suggestBills([tx('2026-11-10', 12000, 'PIX QRS ACADEMIA EX'), tx('2026-12-11', 13000, 'PIX QRS ACADEMIA EX')], [], new Set(), today)
    expect(s).toEqual([{ key: 'bill:pix qrs academia', description: 'PIX QRS ACADEMIA EX', day: 11, amountCents: 13000, estimated: true, categoryId: 'cat' }])
  })
  it('valor igual não é estimado; duas no mesmo mês não contam como mês a mais', () => {
    expect(suggestBills([tx('2026-11-10', 12000, 'ESCOLA EXEMPLO'), tx('2026-12-10', 12000, 'ESCOLA EXEMPLO')], [], new Set(), today)[0]?.estimated).toBe(false)
    expect(suggestBills([tx('2026-12-02', 12000, 'ESCOLA EXEMPLO'), tx('2026-12-20', 12000, 'ESCOLA EXEMPLO')], [], new Set(), today)).toEqual([])
  })
  it('não sugere: parcelada, no cartão, receita, valor muito diferente, já cadastrada ou dispensada', () => {
    const two = (p: Partial<Tx>) => [tx('2026-11-10', 12000, 'LOJA X', p), tx('2026-12-10', 12000, 'LOJA X', p)]
    expect(suggestBills(two({ installmentNumber: 2, installmentTotal: 5 }), [], new Set(), today)).toEqual([])
    expect(suggestBills(two({ cardId: 'v', accountId: null }), [], new Set(), today)).toEqual([])
    expect(suggestBills(two({ kind: 'income' }), [], new Set(), today)).toEqual([])
    expect(suggestBills([tx('2026-11-10', 12000, 'LOJA X'), tx('2026-12-10', 30000, 'LOJA X')], [], new Set(), today)).toEqual([])
    expect(suggestBills(two({}), [{ description: 'loja x' }], new Set(), today)).toEqual([])
    expect(suggestBills(two({}), [], new Set(['bill:loja x']), today)).toEqual([])
  })
  it('só olha os últimos 4 meses', () => {
    expect(suggestBills([tx('2026-05-10', 12000, 'LOJA X'), tx('2026-06-10', 12000, 'LOJA X')], [], new Set(), today)).toEqual([])
  })
})
