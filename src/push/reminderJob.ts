import { cardInvoices, type Bill } from '../domain/planning'
import { reminderMessage, remindersFor } from '../domain/reminders'
import type { Tx } from '../domain/types'
import type { IsoDate } from '../lib/dates'

export interface JobBill extends Bill { householdId: string; scope: 'personal' | 'household'; ownerId: string | null; description: string }
export interface JobCard { id: string; ownerId: string; nickname: string; closingDay: number; dueDay: number; archived: boolean }

/**
 * Roda no servidor (função de lembretes), uma vez por dia: para cada aparelho inscrito, a mensagem do dono.
 * Conta pessoal → só o dono; conta da Casa → todos da casa; fatura → só o dono do cartão.
 */
export function planPushes(input: {
  today: IsoDate
  members: { userId: string; householdId: string }[]
  bills: JobBill[]
  billPayments: { billId: string; dueDate: IsoDate }[]
  cards: JobCard[]
  txs: Tx[]
  subscriptions: { id: string; ownerId: string }[]
}): { subscriptionId: string; message: { title: string; body: string } }[] {
  const paidKeys = new Set(input.billPayments.map((p) => `${p.billId}|${p.dueDate}`))
  const messages = new Map<string, { title: string; body: string } | null>()
  const messageFor = (userId: string) => {
    if (messages.has(userId)) return messages.get(userId) ?? null
    const households = new Set(input.members.filter((m) => m.userId === userId).map((m) => m.householdId))
    const bills = input.bills.filter((b) => households.has(b.householdId) && (b.scope === 'household' || b.ownerId === userId))
    const mine = input.txs.filter((t) => t.ownerId === userId)
    const invoices = input.cards.filter((c) => c.ownerId === userId && !c.archived).flatMap((c) =>
      cardInvoices(mine, { id: c.id, closingDay: c.closingDay, dueDay: c.dueDay }, input.today)
        .map((i) => ({ cardName: c.nickname, due: i.due, remaining: i.total - i.paid })))
    const msg = reminderMessage(remindersFor({ bills, paidKeys, invoices, today: input.today }))
    messages.set(userId, msg)
    return msg
  }
  const out: { subscriptionId: string; message: { title: string; body: string } }[] = []
  for (const s of input.subscriptions) {
    const message = messageFor(s.ownerId)
    if (message) out.push({ subscriptionId: s.id, message })
  }
  return out
}
