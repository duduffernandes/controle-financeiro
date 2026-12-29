import { describe, expect, it } from 'vitest'
import { accountFlow, dayBalances, dayTotal, defaultDueMonth, dueMonthOfTx, inOrigin, invoiceView } from './ledgerView'
import type { Tx } from './types'

const tx = (p: Partial<Tx>): Tx => ({
  id: Math.random().toString(), ownerId: 'u', kind: 'expense', scope: 'personal', date: '2026-12-10', amountCents: 100,
  accountId: null, cardId: null, transferAccountId: null, direction: null, categoryId: null, description: 'x',
  installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
})
const types = new Map([['cc', 'checking'], ['din', 'cash'], ['inv', 'investment']])

describe('origem dos lançamentos', () => {
  it('conta corrente: movimentos da corrente e do dinheiro, com o pagamento da fatura; sem cartão nem investimento', () => {
    expect(inOrigin(tx({ accountId: 'cc' }), 'account', types)).toBe(true)
    expect(inOrigin(tx({ accountId: 'din' }), 'account', types)).toBe(true)
    expect(inOrigin(tx({ accountId: 'cc', cardId: 'v', kind: 'card_payment' }), 'account', types)).toBe(true)
    expect(inOrigin(tx({ cardId: 'v' }), 'account', types)).toBe(false)
    expect(inOrigin(tx({ accountId: 'inv' }), 'account', types)).toBe(false)
  })
  it('cartões: tudo que tem cartão; consolidado: tudo', () => {
    expect(inOrigin(tx({ cardId: 'v' }), 'cards', types)).toBe(true)
    expect(inOrigin(tx({ accountId: 'cc', cardId: 'v', kind: 'card_payment' }), 'cards', types)).toBe(true)
    expect(inOrigin(tx({ accountId: 'cc' }), 'cards', types)).toBe(false)
    expect(inOrigin(tx({ accountId: 'inv' }), 'all', types)).toBe(true)
  })
})

describe('cartões por fatura', () => {
  const visa = { id: 'v', closingDay: 30, dueDay: 6 }
  const master = { id: 'm', closingDay: 31, dueDay: 7 }
  const txs = [
    tx({ cardId: 'v', date: '2026-11-27', amountCents: 8000, invoiceDue: '2027-01-06' }), // compra antiga, fatura de janeiro
    tx({ cardId: 'v', date: '2026-12-31', amountCents: 5000, invoiceDue: '2027-01-06', installmentNumber: 2, installmentTotal: 4 }),
    tx({ cardId: 'v', date: '2026-12-15', amountCents: 2000, kind: 'refund', invoiceDue: '2027-01-06' }),
    tx({ cardId: 'v', date: '2026-12-10', amountCents: 3000 }), // lançada à mão: pelo fechamento (30) → vence 06/01
    tx({ cardId: 'v', date: '2026-11-10', amountCents: 7000, invoiceDue: '2026-12-06' }), // fatura de dezembro
    tx({ cardId: 'v', accountId: 'cc', kind: 'card_payment', date: '2026-12-06', amountCents: 7000, invoiceDue: '2026-12-06' }),
    tx({ cardId: 'm', date: '2026-12-20', amountCents: 10000, invoiceDue: '2027-01-07' }),
  ]
  it('lista as linhas da fatura que vence no mês, com os totais', () => {
    const v = invoiceView(txs, [visa, master], '2027-01', 'v', '2026-12-28')
    expect(v.rows).toHaveLength(4)
    expect(v).toMatchObject({ purchases: 16000, credits: 2000, total: 14000, paid: 0 })
  })
  it('todos os cartões somam; fatura paga mostra o pagamento', () => {
    expect(invoiceView(txs, [visa, master], '2027-01', null, '2026-12-28')).toMatchObject({ total: 24000 })
    const dez = invoiceView(txs, [visa, master], '2026-12', 'v', '2026-12-28')
    expect(dez).toMatchObject({ purchases: 7000, total: 7000, paid: 7000 })
    expect(dez.rows).toHaveLength(2)
  })
  it('fatura padrão: a aberta que vence primeiro', () => {
    expect(defaultDueMonth([visa, master], '2026-12-28')).toBe('2027-01')
    expect(defaultDueMonth([{ id: 'x', closingDay: 3, dueDay: 10 }], '2026-12-28')).toBe('2027-01')
    expect(defaultDueMonth([{ id: 'x', closingDay: 3, dueDay: 10 }], '2026-12-02')).toBe('2026-12')
  })
})

describe('pagamento da fatura sem vencimento informado', () => {
  const visa = { id: 'v', closingDay: 28, dueDay: 6 }
  it('aparece na fatura que já tinha fechado (a que ele pagou), não na aberta', () => {
    expect(dueMonthOfTx(tx({ kind: 'card_payment', cardId: 'v', accountId: 'cc', date: '2026-12-06' }), visa)).toBe('2026-12')
    expect(dueMonthOfTx(tx({ kind: 'card_payment', cardId: 'v', accountId: 'cc', date: '2026-12-30' }), visa)).toBe('2027-01')
    // Compra continua pelo fechamento
    expect(dueMonthOfTx(tx({ cardId: 'v', date: '2026-12-06' }), visa)).toBe('2027-01')
  })
})

describe('entradas e saídas da conta corrente', () => {
  it('conta o dinheiro que entrou e saiu da conta: pagamento da fatura sai; transferência entre correntes não conta', () => {
    const types2 = new Map([['cc', 'checking'], ['cc2', 'checking'], ['inv', 'investment']])
    const flow = accountFlow([
      tx({ kind: 'income', accountId: 'cc', amountCents: 800000 }),
      tx({ kind: 'expense', accountId: 'cc', amountCents: 2000 }),
      tx({ kind: 'card_payment', accountId: 'cc', cardId: 'v', amountCents: 30000 }),
      tx({ kind: 'refund', accountId: 'cc', amountCents: 500 }),
      tx({ kind: 'transfer', accountId: 'cc', transferAccountId: 'cc2', amountCents: 9999 }),
      tx({ kind: 'transfer', accountId: 'cc', transferAccountId: 'inv', amountCents: 1000 }),
      tx({ kind: 'settlement', accountId: 'cc', direction: 'in', amountCents: 700 }),
      tx({ kind: 'expense', cardId: 'v', amountCents: 4000 }),
    ], types2)
    expect(flow).toEqual({ income: 801200, spending: 33000 })
  })
})

describe('total do dia', () => {
  // Num dia: compra no cartão de 100, almoço na conta de 30, pagamento da fatura de 500, salário de 1.000, transferência
  const day = [
    tx({ kind: 'expense', amountCents: 10000, cardId: 'c', accountId: null }),
    tx({ kind: 'expense', amountCents: 3000 }),
    tx({ kind: 'card_payment', amountCents: 50000, cardId: 'c' }),
    tx({ kind: 'income', amountCents: 100000 }),
    tx({ kind: 'transfer', amountCents: 20000 }),
    tx({ kind: 'refund', amountCents: 1000, cardId: 'c', accountId: null }),
  ]
  it('Consolidado e Cartões: o pagamento da fatura não soma de novo as compras do cartão', () => {
    expect(dayTotal(day, 'all')).toBe(-10000 - 3000 + 100000 + 1000)
    expect(dayTotal(day, 'cards')).toBe(-10000 - 3000 + 100000 + 1000)
  })
  it('Conta corrente: o pagamento da fatura é dinheiro saindo da conta', () => {
    expect(dayTotal(day, 'account')).toBe(-10000 - 3000 - 50000 + 100000 + 1000)
  })
  it('acerto entra ou sai conforme o sentido', () => {
    expect(dayTotal([tx({ kind: 'settlement', amountCents: 500, direction: 'in' }), tx({ kind: 'settlement', amountCents: 200, direction: 'out' })], 'all')).toBe(300)
  })
})

describe('saldo no fim do dia (Conta corrente)', () => {
  // Conta com R$ 1.000 no fim de 01/12
  const acc = { id: 'a', ownerId: 'u', referenceBalanceCents: 100000, referenceDate: '2026-12-01' }
  const txs = [
    tx({ kind: 'expense', amountCents: 30000, date: '2026-12-05', accountId: 'a' }),
    tx({ kind: 'expense', amountCents: 9999, date: '2026-12-05', cardId: 'c', accountId: null }), // compra no cartão: não mexe na conta
    tx({ kind: 'income', amountCents: 50000, date: '2026-12-10', accountId: 'a' }),
    tx({ kind: 'card_payment', amountCents: 20000, date: '2026-12-10', accountId: 'a', cardId: 'c' }),
    tx({ kind: 'expense', amountCents: 5000, date: '2026-12-01', accountId: 'a' }),
  ]
  it('como no extrato do banco: saldo depois de tudo o que passou na conta naquele dia', () => {
    const b = dayBalances([acc], txs, ['2026-12-10', '2026-12-05', '2026-12-01', '2026-11-30'])
    expect(Object.fromEntries(b)).toEqual({ '2026-12-10': 100000, '2026-12-05': 70000, '2026-12-01': 100000, '2026-11-30': 105000 })
  })
  it('soma as contas correntes; sem conta, não há saldo', () => {
    const other = { id: 'b', ownerId: 'u', referenceBalanceCents: 5000, referenceDate: '2026-12-01' }
    expect(dayBalances([acc, other], txs, ['2026-12-05']).get('2026-12-05')).toBe(75000)
    expect(dayBalances([], txs, ['2026-12-05']).size).toBe(0)
  })
})
