import { describe, expect, it } from 'vitest'
import { buildNotices } from './notices'
import type { Upcoming } from './dashboard'

const up = (p: Partial<Upcoming>): Upcoming => ({ key: 'k', date: '2026-12-09', title: 'Aluguel', subtitle: '', amount: 1000, kind: 'bill', state: 'upcoming', ...p })

describe('central de avisos', () => {
  it('perigo antes de risco, com link para resolver', () => {
    const n = buildNotices({
      upcoming: [up({ key: 'a', state: 'overdue', title: 'Aluguel' }), up({ key: 'b', state: 'today', title: 'Luz' }), up({ key: 'c', state: 'upcoming' })],
      budgets: [{ id: 'b1', name: 'Alimentação', level: 'warn', pct: 85 }, { id: 'b2', name: 'Lazer e viagens', level: 'over', pct: 120 }],
      toReview: 3,
      closedInvoices: [{ cardName: 'Roxinho', due: '2026-12-12', amount: 50000 }],
    })
    expect(n.map((x) => [x.tone, x.title])).toEqual([
      ['danger', 'Conta atrasada: Aluguel'],
      ['danger', 'Orçamento estourado: Lazer e viagens'],
      ['risk', 'Vence hoje: Luz'],
      ['risk', 'Fatura fechada para pagar: Roxinho'],
      ['risk', 'Orçamento em 85%: Alimentação'],
      ['risk', '3 lançamentos a revisar'],
    ])
    expect(n.find((x) => x.title.includes('revisar'))?.href).toBe('/lancamentos?revisar=1')
  })
  it('um lançamento a revisar no singular; nada → lista vazia', () => {
    expect(buildNotices({ upcoming: [], budgets: [], toReview: 1, closedInvoices: [] })[0]?.title).toBe('1 lançamento a revisar')
    expect(buildNotices({ upcoming: [], budgets: [], toReview: 0, closedInvoices: [] })).toEqual([])
  })
})
