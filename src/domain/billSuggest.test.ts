import { describe, expect, it } from 'vitest'
import { notBillCategories, suggestBills } from './billSuggest'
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
  it('não sugere mercado nem investimento, pela categoria ou pelo nome', () => {
    const two = (d: string, p: Partial<Tx> = {}) => [tx('2026-11-10', 50000, d, p), tx('2026-12-10', 50000, d, p)]
    const skip = new Set(['cat-mercado', 'cat-invest'])
    expect(suggestBills(two('LOJA FICTICIA', { categoryId: 'cat-mercado' }), [], new Set(), today, skip)).toEqual([])
    expect(suggestBills(two('PIX ENVIADO FULANO', { categoryId: 'cat-invest' }), [], new Set(), today, skip)).toEqual([])
    expect(suggestBills(two('SUPERMERCADO EXEMPLO', { categoryId: null }), [], new Set(), today)).toEqual([])
    expect(suggestBills(two('APLICACAO CDB', { categoryId: null }), [], new Set(), today)).toEqual([])
    expect(suggestBills(two('TESOURO DIRETO', { categoryId: null }), [], new Set(), today)).toEqual([])
    expect(suggestBills(two('ESCOLA EXEMPLO'), [], new Set(), today, skip)).toHaveLength(1)
  })
  it('categorias que não viram conta fixa', () => {
    const c = (id: string, name: string, parent_id: string | null) => ({ id, name, kind: 'expense' as const, parent_id, icon: 'x', color: 'x', archived: false, sort_order: 0 })
    const cats = [c('a', 'Alimentação', null), c('m', 'Mercado', 'a'), c('r', 'Restaurante', 'a'), c('i', 'Investimentos', null), c('e', 'Educação', null)]
    expect([...notBillCategories(cats)].sort()).toEqual(['i', 'm'])
  })
})

describe('A receber nas contas fixas', () => {
  it('conta toda da outra pessoa não vira sugestão; parte usa só o meu valor', () => {
    const two = (p: Partial<Tx>) => [tx('2026-11-10', 12000, 'ESCOLA EXEMPLO', p), tx('2026-12-10', 12000, 'ESCOLA EXEMPLO', p)]
    expect(suggestBills(two({ personId: 'mae' }), [], new Set(), today)).toEqual([])
    expect(suggestBills(two({ personId: 'mae', personCents: 2000 }), [], new Set(), today)[0]?.amountCents).toBe(10000)
  })
})
