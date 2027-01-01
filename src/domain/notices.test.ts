import { describe, expect, it } from 'vitest'
import { NOTICE_TYPES, buildNotices, seenKey, visibleNotices } from './notices'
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
    expect(n[0]).toEqual({ key: 'shortfall', type: 'shortfall', tone: 'danger', title: 'O saldo pode não cobrir: Fatura Visa em 06/01', href: '/planejar?aba=entradas', missing: 30000 })
  })
})

describe('lembrete para importar no sino', () => {
  it('fatura fechada e extrato parado viram aviso de risco com link para Importar', () => {
    const n = buildNotices({ upcoming: [], budgets: [], toReview: 0, closedInvoices: [], imports: [
      { key: 'import:card:v|2026-12-30', kind: 'card', name: 'Visa', since: '2026-12-30' },
      { key: 'import:account:cc', kind: 'account', name: 'Corrente', since: '2026-12-20' },
    ] })
    expect(n).toEqual([
      { key: 'import:card:v|2026-12-30', type: 'import', tone: 'risk', title: 'A fatura do cartão Visa fechou: hora de importar', href: '/importar' },
      { key: 'import:account:cc', type: 'import', tone: 'risk', title: 'Hora de importar o extrato: Corrente (o último foi em 20/12)', href: '/importar' },
    ])
  })
})

describe('avisos vistos e desligados', () => {
  const all = buildNotices({
    upcoming: [up({ key: 'bill:a|2026-12-09', state: 'overdue', title: 'Aluguel' })],
    budgets: [{ id: 'b1', name: 'Lazer', level: 'warn', pct: 85 }],
    toReview: 2, closedInvoices: [],
  })
  it('cada aviso tem um tipo nomeado', () => {
    expect(all.map((n) => n.type)).toEqual(['bill', 'budget', 'review'])
    expect(NOTICE_TYPES.map((t) => t.key)).toEqual(['shortfall', 'bill', 'invoice', 'budget', 'import', 'review', 'dispute', 'installment', 'receivable', 'income'])
  })
  it('desligados somem; vistos neste mês saem dos "novos"; no mês seguinte voltam', () => {
    const first = all[0]
    if (!first) throw new Error('sem aviso')
    const v = visibleNotices(all, new Set(['review']), new Set([seenKey(first, '2026-12-20')]), '2026-12-20')
    expect(v.all.map((n) => n.type)).toEqual(['bill', 'budget'])
    expect(v.fresh.map((n) => n.type)).toEqual(['budget'])
    const jan = visibleNotices(all, new Set(), new Set([seenKey(first, '2026-12-20')]), '2027-01-02')
    expect(jan.fresh.map((n) => n.type)).toEqual(['bill', 'budget', 'review'])
    expect(seenKey(first, '2026-12-20')).toBe('bill:a|2026-12-09|2026-12')
  })
})

describe('parcelas que terminam', () => {
  it('aviso bom no fim, com quanto passa a sobrar', () => {
    const n = buildNotices({ upcoming: [], budgets: [], toReview: 0, closedInvoices: [],
      installmentEnd: { month: '2026-12', count: 1, freedCents: 166900, nextMonthName: 'janeiro' } })
    expect(n).toEqual([{ key: 'installment-end:2026-12', type: 'installment', tone: 'good', href: '/lancamentos?parcelados=1',
      title: '1 compra parcelada termina este mês. A partir de janeiro', freed: 166900 }])
  })
  it('sem nenhuma terminando, nada', () => {
    expect(buildNotices({ upcoming: [], budgets: [], toReview: 0, closedInvoices: [], installmentEnd: { month: '2026-12', count: 0, freedCents: 0, nextMonthName: 'janeiro' } })).toEqual([])
  })
})

describe('aviso do A receber', () => {
  const base = { upcoming: [], budgets: [], toReview: 0, closedInvoices: [] }
  it('do dia 1º ao 5: mande o resumo do mês que fechou', () => {
    const n = buildNotices({ ...base, receivable: { month: '2026-12', monthName: 'dezembro', names: ['Mãe Exemplo', 'Irmã Exemplo'], day: 3 } })
    expect(n).toEqual([{ key: 'receivable:2026-12', type: 'receivable', tone: 'risk', href: '/casa?aba=receber&mes=2026-12',
      title: 'Dezembro fechou: mande o resumo para Mãe Exemplo e Irmã Exemplo' }])
    expect(buildNotices({ ...base, receivable: { month: '2026-12', monthName: 'dezembro', names: ['A', 'B', 'C'], day: 1 } })[0]?.title)
      .toBe('Dezembro fechou: mande o resumo para A, B e C')
  })
  it('do dia 6 em diante, ou sem ninguém devendo, nada', () => {
    expect(buildNotices({ ...base, receivable: { month: '2026-12', monthName: 'dezembro', names: ['Mãe Exemplo'], day: 6 } })).toEqual([])
    expect(buildNotices({ ...base, receivable: { month: '2026-12', monthName: 'dezembro', names: [], day: 2 } })).toEqual([])
  })
  it('o tipo pode ser desligado em Ajustes', () => {
    expect(NOTICE_TYPES.map((t) => t.key)).toContain('receivable')
  })
})

describe('avisos das entradas', () => {
  const base = { upcoming: [], budgets: [], toReview: 0, closedInvoices: [] }
  it('entrada cadastrada que parou e entradas que se repetem ainda não cadastradas', () => {
    const n = buildNotices({ ...base, incomes: { stopped: [{ id: 'abcdef123', description: 'Salário exemplo' }], suggested: 2, month: '2027-01' } })
    expect(n).toEqual([
      { key: 'income-stopped:abcdef12|2027-01', type: 'income', tone: 'risk', href: '/planejar?aba=entradas', title: 'Salário exemplo não entrou nos últimos 2 meses. Parou?' },
      { key: 'income-suggested:2027-01', type: 'income', tone: 'good', href: '/planejar?aba=entradas', title: '2 entradas se repetem todo mês: cadastre em Entradas previstas' },
    ])
  })
})
