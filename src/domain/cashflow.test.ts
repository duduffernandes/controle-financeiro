import { describe, expect, it } from 'vitest'
import { cashflow, firstShortfall, personalShortfall } from './cashflow'

const ev = (date: string, amountCents: number, title: string) => ({ date, amountCents, title })

describe('linha do tempo do saldo', () => {
  it('saldo cobre tudo → sem alerta', () => {
    const pts = cashflow(100000, '2026-12-28', [ev('2027-01-06', -50000, 'Fatura Visa')])
    expect(firstShortfall(pts, '2026-12-28')).toBeNull()
  })
  it('falta no dia da fatura: data, título e quanto falta', () => {
    const pts = cashflow(30000, '2026-12-28', [ev('2027-01-02', -10000, 'Academia'), ev('2027-01-06', -50000, 'Fatura Visa')])
    expect(firstShortfall(pts, '2026-12-28')).toEqual({ date: '2027-01-06', title: 'Fatura Visa', missing: 30000 })
  })
  it('entrada no mesmo dia vem antes da saída', () => {
    const pts = cashflow(10000, '2026-12-28', [ev('2027-01-05', -50000, 'Fatura'), ev('2027-01-05', 60000, 'Salário')])
    expect(firstShortfall(pts, '2026-12-28')).toBeNull()
  })
  it('falta além de 10 dias não alerta; saldo já negativo hoje alerta hoje', () => {
    expect(firstShortfall(cashflow(1000, '2026-12-28', [ev('2027-01-20', -5000, 'Conta')]), '2026-12-28')).toBeNull()
    expect(firstShortfall(cashflow(-500, '2026-12-28', []), '2026-12-28')).toEqual({ date: '2026-12-28', title: 'Saldo de hoje', missing: 500 })
  })
  it('evento antes de hoje (atrasado) conta hoje; depois do horizonte fica fora', () => {
    const pts = cashflow(1000, '2026-12-28', [ev('2026-12-20', -3000, 'Fatura atrasada'), ev('2027-03-01', -1, 'Longe')])
    expect(pts.map((p) => [p.date, p.title])).toEqual([['2026-12-28', 'Saldo de hoje'], ['2026-12-28', 'Fatura atrasada']])
    expect(firstShortfall(pts, '2026-12-28')).toEqual({ date: '2026-12-28', title: 'Fatura atrasada', missing: 2000 })
  })
})

describe('alerta da pessoa (o mesmo no app e no celular)', () => {
  const bill = (p: Partial<{ id: string; description: string; firstDue: string; onCard: boolean; amountCents: number }>) =>
    ({ id: 'b', description: 'Aluguel', firstDue: '2027-01-02', recurrence: 'monthly' as const, endDate: null, amountCents: 50000, onCard: false, archived: false, ...p })
  const plans = [{ id: 'p', description: 'Salário', amountCents: 100000, varies: false, day: 20, archived: false }]
  it('conta da conta corrente que o saldo não cobre antes do salário', () => {
    expect(personalShortfall({ bank: 10000, today: '2026-12-28', plans, incomes: [], bills: [bill({})], paidKeys: new Set(), invoices: [] }))
      .toEqual({ date: '2027-01-02', title: 'Aluguel', missing: 40000 })
  })
  it('sem entradas previstas não alerta; conta no cartão, paga ou atrasada fica fora; fatura conta', () => {
    expect(personalShortfall({ bank: 10000, today: '2026-12-28', plans: [], incomes: [], bills: [bill({})], paidKeys: new Set(), invoices: [] })).toBeNull()
    expect(personalShortfall({ bank: 10000, today: '2026-12-28', plans, incomes: [], bills: [bill({ onCard: true }), bill({ id: 'c', firstDue: '2026-12-10' })],
      paidKeys: new Set(['b|2027-01-02']), invoices: [] })).toBeNull()
    expect(personalShortfall({ bank: 10000, today: '2026-12-28', plans, incomes: [], bills: [], paidKeys: new Set(),
      invoices: [{ cardName: 'Visa', due: '2027-01-06', remaining: 30000 }, { cardName: 'Velha', due: '2026-12-01', remaining: 99999 }] }))
      .toEqual({ date: '2027-01-06', title: 'Fatura Visa', missing: 20000 })
  })
})
