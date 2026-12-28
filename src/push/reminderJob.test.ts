import { describe, expect, it } from 'vitest'
import { planPushes } from './reminderJob'
import type { Tx } from '../domain/types'

const H = 'h1'
const base = {
  members: [{ userId: 'edu', householdId: H }, { userId: 'cami', householdId: H }],
  billPayments: [] as { billId: string; dueDate: string }[],
}
const tx = (p: Partial<Tx>): Tx => ({ id: Math.random().toString(), ownerId: 'edu', kind: 'expense', scope: 'personal', date: '2026-12-02', amountCents: 10000,
  accountId: null, cardId: 'c1', transferAccountId: null, direction: null, categoryId: null, description: 'x', installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p })

describe('quem recebe qual lembrete', () => {
  it('conta pessoal só para o dono; da Casa para os dois; fatura só para o dono do cartão', () => {
    const r = planPushes({
      ...base, today: '2026-01-06',
      bills: [
        { id: 'b1', householdId: H, scope: 'personal', ownerId: 'cami', description: 'Academia', firstDue: '2026-01-06', recurrence: 'monthly', endDate: null, amountCents: 1, onCard: false, archived: false },
        { id: 'b2', householdId: H, scope: 'household', ownerId: null, description: 'Aluguel', firstDue: '2026-01-07', recurrence: 'monthly', endDate: null, amountCents: 1, onCard: false, archived: false },
      ],
      cards: [{ id: 'c1', ownerId: 'edu', nickname: 'Cartão Azul', closingDay: 30, dueDay: 6, archived: false }],
      txs: [tx({ date: '2025-12-10' })],
      subscriptions: [{ id: 's1', ownerId: 'edu' }, { id: 's2', ownerId: 'cami' }, { id: 's3', ownerId: 'cami' }],
    })
    const by = Object.fromEntries(r.map((p) => [p.subscriptionId, p.message.body + '|' + p.message.title]))
    expect(by.s1).toContain('Fatura Cartão Azul vence hoje')
    expect(by.s1).toContain('Aluguel vence amanhã')
    expect(by.s1).not.toContain('Academia')
    expect(by.s2).toContain('Academia vence hoje')
    expect(by.s2).toContain('Aluguel')
    expect(by.s2).not.toContain('Fatura')
    expect(by.s3).toBe(by.s2)
  })
  it('sem nada vencendo, ninguém recebe', () => {
    expect(planPushes({ ...base, today: '2026-01-15', bills: [], cards: [], txs: [], subscriptions: [{ id: 's1', ownerId: 'edu' }] })).toEqual([])
  })
})
