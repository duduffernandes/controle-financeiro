import { describe, expect, it } from 'vitest'
import { bestPurchaseDay, cardOverview, simulatePurchase } from './cardView'
import type { Tx } from './types'

let n = 0
const tx = (p: Partial<Tx>): Tx => ({
  id: `t${++n}`, ownerId: 'u', kind: 'expense', scope: 'personal', date: '2026-12-10', amountCents: 100,
  accountId: null, cardId: 'v', transferAccountId: null, direction: null, categoryId: null, description: 'x',
  installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
})
// Fecha dia 28, vence dia 6. Hoje 29/12/2026: a fatura aberta é a que vence em 06/02/2027? Não: fecha 28/01, vence 06/02.
const visa = { id: 'v', closingDay: 28, dueDay: 6, limitCents: 1000000 }
const today = '2026-12-29'

describe('parcelas do cartão por fatura', () => {
  // TV 10x de R$ 500: a parcela 2 foi na fatura que vence em 06/01/2027 (importada com vencimento)
  const txs = [
    tx({ description: 'TV EXEMPLO', amountCents: 50000, installmentNumber: 2, installmentTotal: 10, date: '2026-12-05', invoiceDue: '2027-01-06' }),
    // Curso 3x: a 3ª (última) já veio lançada para a fatura que vence em fevereiro
    tx({ description: 'CURSO EXEMPLO', amountCents: 10000, installmentNumber: 2, installmentTotal: 3, date: '2026-12-05', invoiceDue: '2027-01-06' }),
    tx({ description: 'CURSO EXEMPLO', amountCents: 10000, installmentNumber: 3, installmentTotal: 3, date: '2027-01-05', invoiceDue: '2027-02-06' }),
    tx({ description: 'MERCADO', amountCents: 30000, date: '2026-12-20', invoiceDue: '2027-01-06' }),
    // De outro cartão: fica fora
    tx({ cardId: 'm', description: 'OUTRO', amountCents: 99900, installmentNumber: 1, installmentTotal: 5, date: '2026-12-05', invoiceDue: '2027-01-07' }),
  ]
  const o = cardOverview(txs, visa, today)

  it('fatura aberta pelo vencimento e parcelas contadas por fatura que vence', () => {
    expect(o.openDueMonth).toBe('2027-02')
    // A TV 3/10 ainda não veio em nenhum arquivo: entra estimada na fatura aberta (o curso 3/3 já veio)
    expect(o.openProjectedCents).toBe(50000)
    expect(o.openExpectedCents).toBe(10000 + 50000)
    expect(o.upcoming.slice(0, 3)).toEqual([
      { dueMonth: '2027-03', cents: 50000 }, { dueMonth: '2027-04', cents: 50000 }, { dueMonth: '2027-05', cents: 50000 }])
    expect(o.upcoming).toHaveLength(12)
  })

  it('cada parcelamento: já faturadas, quantas faltam, em que fatura termina e quanto falta pagar', () => {
    const tv = o.plans.find((p) => p.description === 'TV EXEMPLO')
    // Faturas: jan (2), fev (3, a aberta), mar..out (4..10) → faltam 7 depois da aberta
    expect(tv).toMatchObject({ total: 10, billed: 3, remaining: 7, lastDueMonth: '2027-09', remainingCents: 350000, amountCents: 50000, projected: true })
    // O curso termina na fatura aberta: não tem parcela futura, sai da lista
    expect(o.plans.map((p) => p.description)).toEqual(['TV EXEMPLO'])
    expect(o.installmentsLeftCents).toBe(350000)
  })

  it('parcelas que terminam nas próximas 6 faturas', () => {
    expect(o.endings).toEqual([])
    const short = cardOverview([tx({ description: 'FONE', amountCents: 2000, installmentNumber: 1, installmentTotal: 3, date: '2026-12-20', invoiceDue: '2027-01-06' })], visa, today)
    expect(short.endings).toEqual([{ dueMonth: '2027-03', count: 1, freedCents: 2000 }])
  })

  it('limite: comprometido = faturas não pagas (fechadas e aberta) + parcelas das próximas faturas', () => {
    // Fatura de jan (fechada, não paga): TV 500 + curso 100 + mercado 300 = 900; aberta (fev): TV 500 + curso 100 = 600
    expect(o.committedCents).toBe(90000 + 60000 + 350000)
    expect(o.limit).toEqual({ total: 1000000, available: 1000000 - 500000 })
    expect(cardOverview(txs, { ...visa, limitCents: null }, today).limit).toBeNull()
  })

  it('fatura contra a média das 3 anteriores com valor', () => {
    const hist = ['2026-08', '2026-09', '2026-10', '2026-11'].map((m, i) => tx({ description: 'LOJA', amountCents: i === 3 ? 20000 : 10000, date: `${m}-10`, invoiceDue: `${m}-06` }))
    const h = cardOverview(hist, visa, today)
    const nov = h.invoices.find((i) => i.due === '2026-11-06')
    expect(nov?.vs).toMatchObject({ average: 10000, verdict: 'above', periods: 3 })
    expect(h.invoices.find((i) => i.due === '2026-08-06')?.vs.verdict).toBeNull()
  })
})

describe('mesma compra com nomes diferentes no PDF e no Excel', () => {
  // Fatura fechada (vence em jan) veio do PDF: nome curto; a aberta (vence em fev) veio do Excel: nome inteiro
  const txs = [
    tx({ description: 'LOJA*EXEMPLOFIC', amountCents: 5000, installmentNumber: 3, installmentTotal: 10, date: '2026-12-08', invoiceDue: '2027-01-06' }),
    tx({ description: 'Loja*exemploficticia Cidade Bra', amountCents: 5000, installmentNumber: 4, installmentTotal: 10, date: '2027-01-08', invoiceDue: '2027-02-06' }),
    tx({ description: 'CORTINA EXEMPLO', amountCents: 10002, installmentNumber: 1, installmentTotal: 3, date: '2026-12-24', invoiceDue: '2027-01-06' }),
    tx({ description: 'Cortina Exemplocidadebr', amountCents: 10000, installmentNumber: 2, installmentTotal: 3, date: '2027-01-24', invoiceDue: '2027-02-06' }),
  ]
  const o = cardOverview(txs, visa, today)
  it('a fatura aberta não ganha parcela estimada em dobro', () => {
    expect(o.openExpectedCents).toBe(15000)
    expect(o.openProjectedCents).toBe(0)
  })
  it('cada compra aparece uma vez, com o nome inteiro', () => {
    expect(o.plans.map((p) => [p.description, p.billed, p.remaining, p.remainingCents])).toEqual([
      ['Cortina Exemplocidadebr', 2, 1, 10000],
      ['Loja*exemploficticia Cidade Bra', 4, 6, 30000],
    ])
  })
})

describe('melhor dia para comprar e simulador', () => {
  it('melhor dia = dia seguinte ao fechamento; prazo até o vencimento', () => {
    expect(bestPurchaseDay({ closingDay: 28, dueDay: 6 }, '2026-12-10')).toEqual({ day: 29, daysToPay: 39 })
    expect(bestPurchaseDay({ closingDay: 31, dueDay: 10 }, '2026-12-10').day).toBe(1)
  })
  it('simula uma compra parcelada: centavos que sobram vão na 1ª; limite depois da compra', () => {
    const o = cardOverview([tx({ description: 'TV', amountCents: 50000, installmentNumber: 1, installmentTotal: 3, date: '2026-12-29', invoiceDue: '2027-02-06' })], visa, today)
    const s = simulatePurchase(o, { closingDay: 28, dueDay: 6 }, 100001, 3, today)
    expect(s.rows).toEqual([
      { dueMonth: '2027-02', before: 50000, add: 33335, after: 83335 },
      { dueMonth: '2027-03', before: 50000, add: 33333, after: 83333 },
      { dueMonth: '2027-04', before: 50000, add: 33333, after: 83333 },
    ])
    expect(s.limitAfter).toBe(1000000 - 150000 - 100001)
  })
})
