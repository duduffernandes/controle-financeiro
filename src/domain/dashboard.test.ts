import { describe, expect, it } from 'vitest'
import { balanceAt, categoryMonths, balanceVsAverage, cardSummary, cycleStart, dailyBalances, monthSeries, next30Days, projectedBalance, verdictOf } from './dashboard'
import type { Account, Tx } from './types'

const tx = (p: Partial<Tx>): Tx => ({
  id: Math.random().toString(), ownerId: 'u', kind: 'expense', scope: 'personal', date: '2026-03-01', amountCents: 100,
  accountId: null, cardId: null, transferAccountId: null, direction: null, categoryId: null, description: 'x',
  installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
})
const acc: Account = { id: 'a', ownerId: 'u', referenceBalanceCents: 100000, referenceDate: '2026-03-10' }

describe('saldo', () => {
  const txs = [
    tx({ accountId: 'a', kind: 'income', date: '2026-03-05', amountCents: 50000 }), // antes da referência
    tx({ accountId: 'a', date: '2026-03-15', amountCents: 20000 }),
  ]
  it('calcula o saldo antes e depois da data de referência', () => {
    expect(balanceAt(acc, txs, '2026-03-10')).toBe(100000)
    expect(balanceAt(acc, txs, '2026-03-20')).toBe(80000)
    expect(balanceAt(acc, txs, '2026-03-04')).toBe(50000) // antes do salário
  })
  it('série diária bate com o saldo de cada dia', () => {
    const s = dailyBalances([acc], txs, '2026-03-04', '2026-03-16')
    expect(s[0]).toEqual({ date: '2026-03-04', cents: 50000 })
    expect(s.find((d) => d.date === '2026-03-05')?.cents).toBe(100000)
    expect(s.at(-1)).toEqual({ date: '2026-03-16', cents: 80000 })
  })
  it('saldo de hoje × média do mesmo dia nos meses com dados (31 vira o último dia)', () => {
    const a: Account = { id: 'a', ownerId: 'u', referenceBalanceCents: 0, referenceDate: '2026-01-01' }
    const t = [
      tx({ accountId: 'a', kind: 'income', date: '2026-01-02', amountCents: 300000 }),
      tx({ accountId: 'a', date: '2026-02-10', amountCents: 100000 }),
      tx({ accountId: 'a', date: '2026-03-30', amountCents: 50000 }),
    ]
    // Hoje 31/03 = 150.000. Fev (dia 28) = 200.000; jan (31) = 300.000 → média 250.000
    const r = balanceVsAverage([a], t, '2026-03-31', new Set(['2026-01', '2026-02', '2026-03']))
    expect(r).toMatchObject({ current: 150000, average: 250000, diff: -100000, verdict: 'below', periods: 2 })
    expect(Math.round(r.pct ?? 0)).toBe(-40)
    expect(balanceVsAverage([a], t, '2026-03-31', new Set()).verdict).toBeNull()
  })
})

describe('faturas', () => {
  const card = { id: 'c', closingDay: 3, dueDay: 10 }
  it('início do ciclo é o dia seguinte ao fechamento anterior (virada de ano e fevereiro)', () => {
    expect(cycleStart('2027-01', 3)).toBe('2026-12-04')
    expect(cycleStart('2026-03', 30)).toBe('2026-03-01') // fechamento de fevereiro cai no dia 28
  })
  it('fatura aberta comparada com as anteriores até o mesmo dia do ciclo', () => {
    const txs = [
      // ciclo de março (04/02–03/03)
      tx({ cardId: 'c', date: '2026-02-05', amountCents: 10000 }), tx({ cardId: 'c', date: '2026-02-25', amountCents: 50000 }),
      // ciclo de abril (04/03–03/04)
      tx({ cardId: 'c', date: '2026-03-06', amountCents: 30000 }), tx({ cardId: 'c', date: '2026-03-30', amountCents: 40000 }),
      tx({ cardId: 'c', date: '2026-03-07', amountCents: 5000, kind: 'refund' }),
      // ciclo de maio (atual: 04/04–03/05); hoje 08/04 → 4 dias de ciclo
      tx({ cardId: 'c', date: '2026-04-05', amountCents: 45000 }),
      tx({ cardId: 'c', accountId: 'x', date: '2026-04-06', amountCents: 65000, kind: 'card_payment' }), // pagamento não é gasto
    ]
    const s = cardSummary(txs, card, '2026-04-08')
    expect(s).toMatchObject({ month: '2026-05', closing: '2026-05-03', due: '2026-05-10', total: 45000, elapsedDays: 4 })
    // Até o 4º dia: março 10.000; abril 30.000 − 5.000 = 25.000 → média 17.500
    expect(s.vs).toMatchObject({ current: 45000, average: 17500, verdict: 'above', periods: 2 })
    expect(s.history).toEqual([{ month: '2026-03', total: 60000 }, { month: '2026-04', total: 65000 }])
    expect(s.fullAverage).toBe(62500)
  })
  it('usa o vencimento informado pelo banco: compra antiga ou depois do fechamento entra na fatura certa', () => {
    const itau = { id: 'm', closingDay: 30, dueDay: 6 }
    const txs = [
      // fatura que vence 06/12 (ciclo de novembro)
      tx({ cardId: 'm', date: '2026-11-10', amountCents: 20000, invoiceDue: '2026-12-06' }),
      // fatura aberta, que vence 06/01: compra de 27/11 e parcela datada depois do fechamento (31/12)
      tx({ cardId: 'm', date: '2026-11-27', amountCents: 8000, invoiceDue: '2027-01-06' }),
      tx({ cardId: 'm', date: '2026-12-10', amountCents: 30000, invoiceDue: '2027-01-06' }),
      tx({ cardId: 'm', date: '2026-12-31', amountCents: 5000, invoiceDue: '2027-01-06', installmentNumber: 2, installmentTotal: 4 }),
      // pagamento de uma fatura não importada (vence 06/11): não cria mês no histórico
      tx({ cardId: 'm', accountId: 'a', kind: 'card_payment', date: '2026-11-06', amountCents: 99000, invoiceDue: '2026-11-06' }),
    ]
    const s = cardSummary(txs, itau, '2026-12-28')
    expect(s).toMatchObject({ month: '2026-12', due: '2027-01-06', total: 43000 })
    expect(s.history).toEqual([{ month: '2026-11', total: 20000 }])
  })
  it('cartão novo, sem faturas anteriores: sem comparação', () => {
    const s = cardSummary([tx({ cardId: 'c', date: '2026-04-05' })], card, '2026-04-08')
    expect(s.vs.verdict).toBeNull()
    expect(s.history).toEqual([])
  })
})

describe('séries mensais', () => {
  it('compara até o mesmo dia e monta o histórico (mês sem dados fica vazio)', () => {
    const values: Record<string, [number, number]> = { '2026-01': [100, 300], '2026-03': [200, 500], '2026-04': [180, 0] }
    const fn = (m: string, day: number) => (values[m] ? (day >= 31 ? values[m][1] : values[m][0]) : 0)
    const r = monthSeries(fn, '2026-04-15', new Set(['2026-01', '2026-03', '2026-04']))
    expect(r.vs).toMatchObject({ current: 180, average: 150, periods: 2, verdict: 'above' })
    expect(r.fullAverage).toBe(400)
    expect(r.history.map((h) => h.cents)).toEqual([null, null, null, 300, null, 500])
  })
  it('dentro de ±5% é "dentro da média"; média zero não vira porcentagem', () => {
    expect(verdictOf(104, 100, 1).verdict).toBe('within')
    expect(verdictOf(50, 0, 1)).toMatchObject({ pct: null, verdict: 'above' })
  })
})

describe('saldo previsto para o fim do mês', () => {
  it('soma a receita que ainda costuma entrar e tira contas e faturas', () => {
    expect(projectedBalance({ balance: 500000, incomeThisMonth: 0, incomeAverageFullMonth: 850000, billsDueRest: 250000, invoicesDueRest: 119590 }))
      .toEqual({ projected: 980410, expectedIncome: 850000 })
  })
  it('receita já acima da média não soma nada; sem média, também não', () => {
    expect(projectedBalance({ balance: 1000, incomeThisMonth: 900000, incomeAverageFullMonth: 850000, billsDueRest: 0, invoicesDueRest: 0 }).expectedIncome).toBe(0)
    expect(projectedBalance({ balance: 1000, incomeThisMonth: 0, incomeAverageFullMonth: null, billsDueRest: 300, invoicesDueRest: 0 })).toEqual({ projected: 700, expectedIncome: 0 })
  })
})

describe('próximos 30 dias', () => {
  const today = '2026-12-10'
  const bill = (billId: string, due: string, state: 'overdue' | 'today' | 'upcoming', amountCents = 1000) =>
    ({ billId, due, state, amountCents, title: `Conta ${billId}`, subtitle: 'Pessoal' })
  it('junta contas e faturas em ordem, com atrasadas e sem passar de 30 dias', () => {
    const list = next30Days({
      today,
      bills: [bill('aluguel', '2026-12-09', 'overdue'), bill('luz', '2027-01-09', 'upcoming'), bill('longe', '2027-01-10', 'upcoming'), bill('hoje', '2026-12-10', 'today')],
      invoices: [
        { cardId: 'c1', cardName: 'Roxinho', due: '2026-12-12', amount: 50000, state: 'closed' },
        { cardId: 'c2', cardName: 'Zerado', due: '2026-12-15', amount: 0, state: 'paid' },
      ],
    })
    expect(list.map((u) => [u.key, u.state])).toEqual([
      ['bill:aluguel|2026-12-09', 'overdue'], ['bill:hoje|2026-12-10', 'today'], ['invoice:c1|2026-12-12', 'soon'], ['bill:luz|2027-01-09', 'upcoming'],
    ])
    expect(list[2]).toMatchObject({ kind: 'invoice', title: 'Fatura Roxinho', amount: 50000 })
  })
})

describe('próximos 30 dias: faturas atrasadas do mesmo cartão juntas', () => {
  it('vira uma linha só, com a soma, a data mais antiga e a quantidade', () => {
    const r = next30Days({
      today: '2026-12-28',
      bills: [],
      invoices: [
        { cardId: 'c1', cardName: 'Azul', due: '2026-10-10', amount: 10000, state: 'closed' },
        { cardId: 'c1', cardName: 'Azul', due: '2026-11-10', amount: 20000, state: 'closed' },
        { cardId: 'c1', cardName: 'Azul', due: '2027-01-10', amount: 5000, state: 'open' },
        { cardId: 'c2', cardName: 'Verde', due: '2026-12-10', amount: 3000, state: 'closed' },
      ],
    })
    expect(r.map((u) => [u.title, u.date, u.amount, u.state, u.subtitle, u.count ?? 1])).toEqual([
      ['Fatura Azul', '2026-10-10', 30000, 'overdue', '2 faturas atrasadas', 2],
      ['Fatura Verde', '2026-12-10', 3000, 'overdue', 'Fatura fechada', 1],
      ['Fatura Azul', '2027-01-10', 5000, 'upcoming', 'Fatura aberta', 1],
    ])
  })
})

describe('12 meses por categoria', () => {
  it('soma o grupo (com subcategorias) por mês, com zeros nos meses sem gasto', () => {
    const rows = [
      { date: '2026-12-05', cents: 1000, categoryId: 'mercado' },
      { date: '2026-12-20', cents: 500, categoryId: 'alim' },
      { date: '2026-10-01', cents: 700, categoryId: 'mercado' },
      { date: '2026-12-02', cents: 9999, categoryId: 'outro' },
      { date: '2025-12-31', cents: 9999, categoryId: 'mercado' },
    ]
    const r = categoryMonths(rows, new Set(['alim', 'mercado']), '2026-12', 3)
    expect(r).toEqual([{ month: '2026-10', cents: 700 }, { month: '2026-11', cents: 0 }, { month: '2026-12', cents: 1500 }])
    expect(categoryMonths(rows, new Set(['alim', 'mercado']), '2026-12', 12)).toHaveLength(12)
  })
})

describe('saldo previsto com entradas cadastradas', () => {
  it('usa o que falta entrar das entradas previstas no lugar da média', () => {
    expect(projectedBalance({ balance: 10000, incomeThisMonth: 0, incomeAverageFullMonth: 500000, billsDueRest: 2000, invoicesDueRest: 3000, plannedIncomeRest: 40000 }))
      .toEqual({ projected: 45000, expectedIncome: 40000 })
    expect(projectedBalance({ balance: 10000, incomeThisMonth: 0, incomeAverageFullMonth: 500000, billsDueRest: 0, invoicesDueRest: 0, plannedIncomeRest: 0 }).expectedIncome).toBe(0)
  })
})
