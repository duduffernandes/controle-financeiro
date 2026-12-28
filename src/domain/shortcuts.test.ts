import { describe, expect, it } from 'vitest'
import { topShortcuts } from './shortcuts'
import type { Tx } from './types'

const tx = (p: Partial<Tx>): Tx => ({
  id: Math.random().toString(36), ownerId: 'u', kind: 'expense', scope: 'personal', date: '2026-12-01', amountCents: 1000,
  accountId: 'a', cardId: null, transferAccountId: null, direction: null, categoryId: 'pad', description: 'Padaria Bom Pão',
  installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
})

describe('atalhos do novo lançamento', () => {
  it('agrupa os repetidos e usa o último valor', () => {
    const r = topShortcuts([
      tx({ date: '2026-12-01', amountCents: 1200 }),
      tx({ date: '2026-12-20', amountCents: 1500, description: 'PADARIA BOM PAO' }),
      tx({ description: 'Uma vez só', categoryId: 'x' }),
    ], '2026-12-28')
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ kind: 'expense', categoryId: 'pad', accountId: 'a', cardId: null, scope: 'personal', lastAmountCents: 1500, count: 2 })
  })
  it('no máximo 5, os mais usados primeiro; ignora transferências, pagamentos e o que é antigo', () => {
    const many = ['A', 'B', 'C', 'D', 'E', 'F'].flatMap((n, i) => Array.from({ length: i + 2 }, () => tx({ description: `Loja ${n}`, categoryId: n })))
    const r = topShortcuts([
      ...many,
      tx({ kind: 'transfer', description: 'Transf', categoryId: null }), tx({ kind: 'transfer', description: 'Transf', categoryId: null }),
      tx({ kind: 'card_payment', description: 'Fatura', categoryId: null }), tx({ kind: 'card_payment', description: 'Fatura', categoryId: null }),
      tx({ description: 'Velho', date: '2026-06-01' }), tx({ description: 'Velho', date: '2026-06-02' }),
    ], '2026-12-28')
    expect(r.map((s) => s.description)).toEqual(['Loja F', 'Loja E', 'Loja D', 'Loja C', 'Loja B'])
  })
  it('mesmo lugar em cartões diferentes são atalhos diferentes', () => {
    const r = topShortcuts([tx({ cardId: 'c1', accountId: null }), tx({ cardId: 'c1', accountId: null }), tx({ cardId: 'c2', accountId: null }), tx({ cardId: 'c2', accountId: null })], '2026-12-28')
    expect(r.map((s) => s.cardId).sort()).toEqual(['c1', 'c2'])
  })
})
