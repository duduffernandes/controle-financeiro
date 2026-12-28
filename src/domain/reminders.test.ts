import { describe, expect, it } from 'vitest'
import { reminderMessage, remindersFor } from './reminders'

const bill = (id: string, description: string, firstDue: string, recurrence: 'none' | 'monthly' = 'monthly') =>
  ({ id, description, firstDue, recurrence, endDate: null, amountCents: 1000, onCard: false, archived: false })

describe('lembretes do dia', () => {
  it('só o que vence hoje ou amanhã e não foi pago; nunca o valor', () => {
    const bills = [bill('a', 'Aluguel', '2026-01-29'), bill('b', 'Internet', '2026-01-28'), bill('c', 'Escola', '2026-01-30'), bill('d', 'Luz', '2026-01-27')]
    const invoices = [{ cardName: 'Cartão Azul', due: '2027-01-06', remaining: 5000 }, { cardName: 'Cartão Preto', due: '2027-01-05', remaining: 0 }]
    const r = remindersFor({ bills, paidKeys: new Set(['b|2026-12-28']), invoices, today: '2026-12-28' })
    expect(r).toEqual([{ text: 'Aluguel vence amanhã', due: '2026-12-29' }])
    const r2 = remindersFor({ bills: [], paidKeys: new Set(), invoices, today: '2027-01-05' })
    expect(r2).toEqual([{ text: 'Fatura Cartão Azul vence amanhã', due: '2027-01-06' }])
  })
  it('hoje antes de amanhã; mensagem sem valores', () => {
    const r = remindersFor({ bills: [bill('a', 'Aluguel', '2026-01-29'), bill('b', 'Internet', '2026-01-28')], paidKeys: new Set(), invoices: [], today: '2026-12-28' })
    expect(r.map((x) => x.text)).toEqual(['Internet vence hoje', 'Aluguel vence amanhã'])
    expect(reminderMessage(r)).toEqual({ title: '2 contas vencem hoje ou amanhã', body: 'Internet vence hoje · Aluguel vence amanhã' })
    expect(reminderMessage(r.slice(0, 1))).toEqual({ title: 'Internet vence hoje', body: 'Toque para abrir o Controle Financeiro.' })
    expect(reminderMessage([])).toBeNull()
    expect(JSON.stringify(reminderMessage(r))).not.toMatch(/R\$|\d+,\d\d/)
  })
})

describe('lembretes novos: saldo que não cobre e fatura que fechou', () => {
  it('saldo que não cobre em até 3 dias vem primeiro, sem valor', () => {
    const r = remindersFor({ bills: [], paidKeys: new Set(), invoices: [], today: '2026-12-28', shortfall: { date: '2026-12-30', title: 'Fatura Visa' } })
    expect(r).toEqual([{ text: 'O saldo pode não cobrir Fatura Visa em 30/12', due: '2026-12-28', other: true }])
    expect(remindersFor({ bills: [], paidKeys: new Set(), invoices: [], today: '2026-12-28', shortfall: { date: '2027-01-02', title: 'X' } })).toEqual([])
  })
  it('cartão que fechou ontem lembra de importar', () => {
    const r = remindersFor({ bills: [], paidKeys: new Set(), invoices: [], today: '2026-12-31', closedYesterday: ['Visa'] })
    expect(r).toEqual([{ text: 'A fatura do cartão Visa fechou: hora de importar', due: '2026-12-31', other: true }])
    expect(JSON.stringify(reminderMessage(r))).not.toMatch(/R\$|\d+,\d\d/)
  })
  it('título com vários avisos fala de avisos, não só de contas', () => {
    const r = remindersFor({ bills: [], paidKeys: new Set(), invoices: [{ cardName: 'Azul', due: '2026-12-29', remaining: 1 }], today: '2026-12-28', closedYesterday: ['Visa'] })
    expect(reminderMessage(r)?.title).toBe('2 avisos do Controle Financeiro')
  })
})
