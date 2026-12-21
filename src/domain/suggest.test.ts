import { describe, expect, it } from 'vitest'
import { merchantKey, suggestFromHistory } from './suggest'
import type { Tx } from './types'

const base: Tx = {
  id: '1', ownerId: 'e', kind: 'expense', scope: 'personal', date: '2026-03-10', amountCents: 1000,
  accountId: 'cc', cardId: null, transferAccountId: null, direction: null, categoryId: 'mercado',
  description: 'Mercado Bom Preço', installmentNumber: null, installmentTotal: null, outsideAverage: false,
}

describe('sugestões pelo histórico', () => {
  it('normaliza acentos, números e parcelas', () => {
    expect(merchantKey('PADARIA São João 123')).toBe('padaria sao joao')
    expect(merchantKey('Loja X 3/10')).toBe('loja x')
  })
  it('sugere categoria, origem e escopo do mesmo estabelecimento', () => {
    const h: Tx[] = [
      { ...base, id: 'a', description: 'Padaria Pão Quente', categoryId: 'padaria', cardId: 'nu', accountId: null, scope: 'household' },
      { ...base, id: 'b', description: 'Padaria Pao Quente', categoryId: 'padaria', cardId: 'nu', accountId: null, scope: 'household' },
      { ...base, id: 'c' },
    ]
    expect(suggestFromHistory(h, 'padaria pão quente', 'expense')).toEqual({
      categoryId: 'padaria', source: 'card:nu', scope: 'household',
    })
  })
  it('estabelecimento novo: sugere só a origem mais usada, sem chutar categoria', () => {
    const s = suggestFromHistory([base, { ...base, id: 'z' }], 'Loja Nova', 'expense')
    expect(s).toEqual({ categoryId: null, source: 'account:cc', scope: null })
  })
  it('sem histórico', () => {
    expect(suggestFromHistory([], 'x', 'expense')).toEqual({ categoryId: null, source: null, scope: null })
  })
})
