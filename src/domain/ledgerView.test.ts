import { describe, expect, it } from 'vitest'
import { defaultDueMonth, inOrigin, invoiceView } from './ledgerView'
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
