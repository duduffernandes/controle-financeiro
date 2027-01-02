import { describe, expect, it } from 'vitest'
import { learnedSuggestions, reviewSummary, sourceHint , sectionSummary } from './importScreen'

describe('texto de cada origem em "De onde é o arquivo?"', () => {
  it('conta: último extrato e, se passou de 10 dias, quantos', () => {
    expect(sourceHint({ kind: 'account', lastImportAt: '2026-12-28T15:00:00Z' }, '2026-12-31')).toBe('último extrato 28/12')
    expect(sourceHint({ kind: 'account', lastImportAt: '2026-12-01T15:00:00Z' }, '2026-12-31')).toBe('último extrato 01/12 · 30 dias')
    expect(sourceHint({ kind: 'account', lastImportAt: null }, '2026-12-31')).toBe('nenhuma importação ainda')
  })

  it('cartão: fatura que fechou e não foi importada, senão o próximo fechamento', () => {
    expect(sourceHint({ kind: 'card', closingDay: 20, lastImportAt: '2026-11-22T12:00:00Z', lastPeriodEnd: '2026-11-20' }, '2026-12-31')).toBe('fatura fechou 20/12')
    expect(sourceHint({ kind: 'card', closingDay: 20, lastImportAt: '2026-12-22T12:00:00Z', lastPeriodEnd: '2026-12-20' }, '2026-12-31')).toBe('fatura fecha 20/01')
    expect(sourceHint({ kind: 'card', closingDay: 5, lastImportAt: null, lastPeriodEnd: null }, '2026-12-31')).toBe('fatura fecha 05/01')
    // No dia do fechamento a fatura ainda está fechando
    expect(sourceHint({ kind: 'card', closingDay: 31, lastImportAt: null, lastPeriodEnd: null }, '2026-12-31')).toBe('fatura fecha 31/12')
  })
})

describe('resumo do Conferir', () => {
  const row = (signedCents: number, status: 'new' | 'duplicate' | 'match', include = true, action: 'insert' | 'link' = 'insert') =>
    ({ row: { signedCents }, status: { kind: status }, include, action })

  it('conta os que entram, os repetidos e soma entradas e saídas só do que entra', () => {
    const s = reviewSummary([
      row(-14250, 'new'), row(600000, 'new'), row(-23000, 'match', true, 'link'), row(-3990, 'duplicate', false), row(-8900, 'new', false),
    ], { inserts: 2, links: 1, noCategory: 1 })
    expect(s).toEqual({ entering: 2, existing: 1, similar: 1, noCategory: 1, outCents: 14250, inCents: 600000 })
  })
})

describe('Aprendi com esta importação', () => {
  it('só as sugestões das lojas que vieram neste arquivo', () => {
    const sug = [
      { pattern: 'posto exemplo', categoryId: 'c1', scope: 'personal' as const, count: 4 },
      { pattern: 'padaria exemplo', categoryId: 'c2', scope: 'personal' as const, count: 3 },
    ]
    expect(learnedSuggestions(sug, ['POSTO EXEMPLO 123', 'MERCADO X']).map((s) => s.pattern)).toEqual(['posto exemplo'])
  })
})

describe('resumo das seções', () => {
  const r = (section: 'doubt' | 'new' | 'existing', signedCents: number, v: Record<string, unknown> = {}) =>
    ({ section, include: section === 'new', decision: null, categoryId: 'c', kind: 'expense', row: { signedCents }, ...v }) as unknown as Parameters<typeof sectionSummary>[0][number]
  it('conta cada seção, marcados, dúvidas em aberto e alterados', () => {
    const rows = [
      r('new', -495), r('new', -495), r('new', -21000, { categoryId: null }), r('new', -6340, { include: false }),
      r('doubt', -3950), r('doubt', 12990, { decision: 'a' }),
      r('existing', -9990), r('existing', -1499, { edited: true }),
    ]
    expect(sectionSummary(rows, 1)).toEqual({ total: 8, doubts: 3, open: 2, fresh: 4, marked: 3, existing: 2, edited: 1, outCents: 21990, inCents: 0, noCategory: 1 })
  })
})
