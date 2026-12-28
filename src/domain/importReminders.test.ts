import { describe, expect, it } from 'vitest'
import { importReminders, lastClosing } from './importReminders'

const card = { id: 'v', nickname: 'Visa', closingDay: 30, archived: false }
const account = { id: 'cc', nickname: 'Corrente', type: 'checking', archived: false }
const batch = (p: { cardId?: string; accountId?: string; createdAt: string; periodEnd?: string }) =>
  ({ cardId: p.cardId ?? null, accountId: p.accountId ?? null, createdAt: p.createdAt, periodEnd: p.periodEnd ?? null })

describe('lembrete para importar', () => {
  it('último fechamento antes de hoje (dia 31 vira o último dia do mês)', () => {
    expect(lastClosing(30, '2026-12-31')).toBe('2026-12-30')
    expect(lastClosing(30, '2026-12-30')).toBe('2026-11-30')
    expect(lastClosing(31, '2027-03-01')).toBe('2027-02-28')
  })
  it('cartão: depois do fechamento, sem importação nova → lembrete; importou depois → nada', () => {
    const old = batch({ cardId: 'v', createdAt: '2026-12-02T10:00:00Z' })
    expect(importReminders({ cards: [card], accounts: [], batches: [old], today: '2026-12-31' }))
      .toEqual([{ key: 'import:card:v|2026-12-30', kind: 'card', name: 'Visa', since: '2026-12-30' }])
    const fresh = batch({ cardId: 'v', createdAt: '2026-12-31T11:00:00Z' })
    expect(importReminders({ cards: [card], accounts: [], batches: [old, fresh], today: '2026-12-31' })).toEqual([])
  })
  it('cartão nunca importado ou arquivado não lembra', () => {
    expect(importReminders({ cards: [card, { ...card, id: 'm', archived: true }], accounts: [], batches: [batch({ cardId: 'm', createdAt: '2026-01-01T00:00:00Z' })], today: '2026-12-31' })).toEqual([])
  })
  it('conta corrente: última importação há mais de 7 dias → lembrete; investimento não', () => {
    const b = batch({ accountId: 'cc', createdAt: '2026-12-20T15:00:00Z' })
    expect(importReminders({ cards: [], accounts: [account], batches: [b], today: '2026-12-28' }))
      .toEqual([{ key: 'import:account:cc', kind: 'account', name: 'Corrente', since: '2026-12-20' }])
    expect(importReminders({ cards: [], accounts: [account], batches: [b], today: '2026-12-27' })).toEqual([])
    expect(importReminders({ cards: [], accounts: [{ ...account, type: 'investment' }], batches: [b], today: '2026-12-28' })).toEqual([])
  })
})
