import { describe, expect, it } from 'vitest'
import {
  accountEffect, addMonths, availableNow, buildInstallments, nextDueDate, openCardDebt, cardEffect, currentBalance, incomeEffect,
  spendingByCategory, spendingEffect, splitInstallments,
} from './rules'
import type { Tx } from './types'

let n = 0
function tx(p: Partial<Tx>): Tx {
  n += 1
  return {
    id: `t${n}`, ownerId: 'e', kind: 'expense', scope: 'personal', date: '2026-03-10', amountCents: 1000,
    accountId: 'cc', cardId: null, transferAccountId: null, direction: null, categoryId: 'mercado',
    description: 'x', installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
  }
}

describe('regras 1–4: o que é gasto', () => {
  it('gasto conta; receita não é gasto', () => {
    expect(spendingEffect(tx({ kind: 'expense' }))).toBe(1000)
    expect(spendingEffect(tx({ kind: 'income' }))).toBe(0)
    expect(incomeEffect(tx({ kind: 'income' }))).toBe(1000)
  })
  it('1. pagamento de fatura não é gasto', () => {
    expect(spendingEffect(tx({ kind: 'card_payment', cardId: 'nu' }))).toBe(0)
  })
  it('2. transferência entre contas próprias (inclui aplicação/resgate) não é gasto nem receita', () => {
    const t = tx({ kind: 'transfer', transferAccountId: 'poup' })
    expect(spendingEffect(t)).toBe(0)
    expect(incomeEffect(t)).toBe(0)
  })
  it('3. Pix de acerto não é gasto nem receita', () => {
    const t = tx({ kind: 'settlement', direction: 'in' })
    expect(spendingEffect(t)).toBe(0)
    expect(incomeEffect(t)).toBe(0)
  })
  it('4. estorno reduz o gasto da categoria original', () => {
    const m = spendingByCategory([
      tx({ amountCents: 5000, categoryId: 'lazer' }),
      tx({ kind: 'refund', amountCents: 2000, categoryId: 'lazer' }),
      tx({ amountCents: 300, categoryId: 'mercado' }),
      tx({ kind: 'card_payment', amountCents: 9999, categoryId: null }),
    ])
    expect(m.get('lazer')).toBe(3000)
    expect(m.get('mercado')).toBe(300)
    expect(m.has(null)).toBe(false)
  })
})

describe('regra 7: saldo bancário', () => {
  it('cada tipo mexe na conta no sentido certo', () => {
    expect(accountEffect(tx({ kind: 'expense' }), 'cc')).toBe(-1000)
    expect(accountEffect(tx({ kind: 'income' }), 'cc')).toBe(1000)
    expect(accountEffect(tx({ kind: 'refund' }), 'cc')).toBe(1000)
    expect(accountEffect(tx({ kind: 'settlement', direction: 'out' }), 'cc')).toBe(-1000)
    expect(accountEffect(tx({ kind: 'settlement', direction: 'in' }), 'cc')).toBe(1000)
  })
  it('transferência sai de uma e entra na outra', () => {
    const t = tx({ kind: 'transfer', transferAccountId: 'poup' })
    expect(accountEffect(t, 'cc')).toBe(-1000)
    expect(accountEffect(t, 'poup')).toBe(1000)
    expect(accountEffect(t, 'outra')).toBe(0)
  })
  it('compra no cartão não mexe na conta; o pagamento da fatura mexe', () => {
    const compra = tx({ accountId: null, cardId: 'nu' })
    const pagamento = tx({ kind: 'card_payment', accountId: 'cc', cardId: 'nu' })
    expect(accountEffect(compra, 'cc')).toBe(0)
    expect(accountEffect(pagamento, 'cc')).toBe(-1000)
    expect(cardEffect(compra, 'nu')).toBe(1000)
    expect(cardEffect(pagamento, 'nu')).toBe(-1000)
  })
  it('gasto da casa pago por mim sai 100% da minha conta', () => {
    expect(accountEffect(tx({ scope: 'household', amountCents: 20000 }), 'cc')).toBe(-20000)
  })
})

describe('regra 8: saldo atual', () => {
  const conta = { id: 'cc', ownerId: 'e', referenceBalanceCents: 100000, referenceDate: '2026-03-10' }
  it('soma só os lançamentos POSTERIORES à data de referência', () => {
    const txs = [
      tx({ date: '2026-03-10', amountCents: 5000 }), // mesmo dia: já está no saldo informado
      tx({ date: '2026-03-11', amountCents: 2500 }),
      tx({ date: '2026-03-12', kind: 'income', amountCents: 10000 }),
      tx({ date: '2026-03-09', amountCents: 99999 }),
    ]
    expect(currentBalance(conta, txs)).toBe(107500)
  })
  it('sem lançamentos, é o saldo informado', () => expect(currentBalance(conta, [])).toBe(100000))
})

describe('regra 5: parcelamento', () => {
  it('divide em centavos inteiros e o resto vai nas primeiras', () => {
    expect(splitInstallments(100, 3)).toEqual([34, 33, 33])
    expect(splitInstallments(120000, 10)).toEqual(Array(10).fill(12000))
    expect(splitInstallments(1, 2)).toEqual([1, 0])
    expect(splitInstallments(99999, 7).reduce((a, b) => a + b, 0)).toBe(99999)
  })
  it('recusa entradas inválidas', () => {
    expect(() => splitInstallments(100, 0)).toThrow()
    expect(() => splitInstallments(10.5, 2)).toThrow()
  })
  it('uma parcela por mês, com dia 31 e fevereiro', () => {
    expect(buildInstallments(30000, 3, '2026-01-31').map((p) => p.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31'])
    expect(buildInstallments(30000, 3, '2026-01-31').map((p) => `${p.installmentNumber}/${p.installmentTotal}`)).toEqual(['1/3', '2/3', '3/3'])
  })
  it('virada de ano e ano bissexto', () => {
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15')
    expect(addMonths('2027-12-29', 2)).toBe('2028-02-29')
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28')
  })
})

describe('Início: disponível e vencimentos', () => {
  it('disponível de verdade desconta faturas em aberto, sem somar cartão com crédito', () => {
    expect(availableNow(500000, [123456, -2000])).toBe(376544)
    expect(availableNow(500000, [100000], 30000)).toBe(370000)
  })
  it('dívida do cartão até hoje, sem parcelas futuras e sem contar o pagamento duas vezes', () => {
    const base = { ownerId: 'u', scope: 'personal' as const, accountId: null, transferAccountId: null, direction: null, categoryId: null,
      description: 'x', installmentNumber: null, installmentTotal: null, outsideAverage: false }
    const txs = [
      { ...base, id: '1', kind: 'expense' as const, date: '2026-03-01', amountCents: 30000, cardId: 'c' },
      { ...base, id: '2', kind: 'expense' as const, date: '2026-04-01', amountCents: 30000, cardId: 'c' }, // parcela futura
      { ...base, id: '3', kind: 'card_payment' as const, date: '2026-03-10', amountCents: 10000, cardId: 'c', accountId: 'a' },
      { ...base, id: '4', kind: 'refund' as const, date: '2026-03-11', amountCents: 5000, cardId: 'c' },
    ]
    expect(openCardDebt(txs, 'c', '2026-03-15')).toBe(15000)
  })
  it('próximo vencimento: hoje conta, dia 31 em fevereiro, virada de ano', () => {
    expect(nextDueDate('2026-03-10', 10)).toBe('2026-03-10')
    expect(nextDueDate('2026-03-11', 10)).toBe('2026-04-10')
    expect(nextDueDate('2026-01-31', 31)).toBe('2026-01-31')
    expect(nextDueDate('2026-02-01', 31)).toBe('2026-02-28')
    expect(nextDueDate('2026-12-20', 5)).toBe('2027-01-05')
  })
})
