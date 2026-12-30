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
    // Orçamento abre a aba Orçamento (a 1ª aba de Planejar é Economizar)
    expect(n.filter((x) => x.title.includes('Orçamento')).map((x) => x.href)).toEqual(['/planejar?aba=orcamento', '/planejar?aba=orcamento'])
  })
  it('um lançamento a revisar no singular; nada → lista vazia', () => {
    expect(buildNotices({ upcoming: [], budgets: [], toReview: 1, closedInvoices: [] })[0]?.title).toBe('1 lançamento a revisar')
    expect(buildNotices({ upcoming: [], budgets: [], toReview: 0, closedInvoices: [] })).toEqual([])
  })

  it('várias faturas atrasadas do mesmo cartão viram um aviso só, com a quantidade', () => {
    const n = buildNotices({
      upcoming: [
        up({ key: 'a', kind: 'invoice', title: 'Fatura Cartão Azul', state: 'overdue', date: '2026-10-10' }),
        up({ key: 'b', kind: 'invoice', title: 'Fatura Cartão Azul', state: 'overdue', date: '2026-11-10' }),
        up({ key: 'c', kind: 'invoice', title: 'Fatura Cartão Verde', state: 'overdue', date: '2026-11-10' }),
      ],
      budgets: [], toReview: 0, closedInvoices: [],
    })
    expect(n.map((x) => x.title)).toEqual(['2 faturas atrasadas: Cartão Azul', 'Fatura atrasada: Cartão Verde'])
  })

  it('linha que já junta várias faturas conta todas no aviso', () => {
    const n = buildNotices({ upcoming: [up({ key: 'a', kind: 'invoice', title: 'Fatura Azul', state: 'overdue', count: 3 })], budgets: [], toReview: 0, closedInvoices: [] })
    expect(n[0]?.title).toBe('3 faturas atrasadas: Azul')
  })
})

describe('aviso de saldo que não cobre', () => {
  it('vem primeiro, como perigo, com a data e o nome do que não cobre', () => {
    const n = buildNotices({ upcoming: [up({ key: 'a', state: 'overdue', title: 'Aluguel' })], budgets: [], toReview: 0, closedInvoices: [],
      shortfall: { date: '2027-01-06', title: 'Fatura Visa', missing: 30000 } })
    expect(n[0]).toEqual({ key: 'shortfall', tone: 'danger', title: 'O saldo pode não cobrir: Fatura Visa em 06/01', href: '/planejar?aba=entradas' })
  })
})

describe('lembrete para importar no sino', () => {
  it('fatura fechada e extrato parado viram aviso de risco com link para Importar', () => {
    const n = buildNotices({ upcoming: [], budgets: [], toReview: 0, closedInvoices: [], imports: [
      { key: 'import:card:v|2026-12-30', kind: 'card', name: 'Visa', since: '2026-12-30' },
      { key: 'import:account:cc', kind: 'account', name: 'Corrente', since: '2026-12-20' },
    ] })
    expect(n).toEqual([
      { key: 'import:card:v|2026-12-30', tone: 'risk', title: 'A fatura do cartão Visa fechou: hora de importar', href: '/importar' },
      { key: 'import:account:cc', tone: 'risk', title: 'Hora de importar o extrato: Corrente (o último foi em 20/12)', href: '/importar' },
    ])
  })
})
