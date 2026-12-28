import { personalShortfall } from '../domain/cashflow'
import { importReminders, type ReminderBatch } from '../domain/importReminders'
import type { IncomePlan } from '../domain/incomePlans'
import { cardInvoices, type Bill } from '../domain/planning'
import { currentBalance } from '../domain/rules'
import { reminderMessage, remindersFor } from '../domain/reminders'
import type { Tx } from '../domain/types'
import type { IsoDate } from '../lib/dates'

export interface JobBill extends Bill { householdId: string; scope: 'personal' | 'household'; ownerId: string | null; description: string; payerId?: string | null }
export interface JobCard { id: string; ownerId: string; nickname: string; closingDay: number; dueDay: number; archived: boolean }
export interface JobAccount { id: string; ownerId: string; type: string; archived: boolean; referenceBalanceCents: number; referenceDate: IsoDate }

const yesterdayOf = (d: IsoDate): IsoDate => new Date(Date.parse(`${d}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/**
 * Roda no servidor (função de lembretes), uma vez por dia: para cada aparelho inscrito, a mensagem do dono.
 * Conta pessoal → só o dono; conta da Casa → todos da casa; fatura → só o dono do cartão.
 * Também: "o saldo pode não cobrir" (só com entradas previstas; mesma regra do app) e "a fatura fechou: hora de importar"
 * (no dia seguinte ao fechamento, para cartões já importados alguma vez). Nunca com valores.
 */
export function planPushes(input: {
  today: IsoDate
  members: { userId: string; householdId: string }[]
  bills: JobBill[]
  billPayments: { billId: string; dueDate: IsoDate }[]
  cards: JobCard[]
  txs: Tx[]
  subscriptions: { id: string; ownerId: string }[]
  /** Contas (corrente e dinheiro), entradas previstas e importações: para os lembretes novos */
  accounts?: JobAccount[]
  incomePlans?: (IncomePlan & { ownerId: string })[]
  batches?: (ReminderBatch & { ownerId: string })[]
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
    const accounts = (input.accounts ?? []).filter((a) => a.ownerId === userId && !a.archived && (a.type === 'checking' || a.type === 'cash'))
    const bank = accounts.reduce((s, a) => s + currentBalance({ id: a.id, ownerId: a.ownerId, referenceBalanceCents: a.referenceBalanceCents, referenceDate: a.referenceDate }, mine, input.today), 0)
    const shortfall = accounts.length > 0 ? personalShortfall({
      bank, today: input.today, plans: (input.incomePlans ?? []).filter((p) => p.ownerId === userId),
      incomes: mine.filter((t) => t.kind === 'income').map((t) => ({ date: t.date, amountCents: t.amountCents, description: t.description })),
      // Igual ao app: as minhas e as da Casa que eu costumo pagar
      bills: bills.filter((b) => b.scope === 'personal' || b.payerId === userId), paidKeys, invoices,
    }) : null
    const yesterday = yesterdayOf(input.today)
    const closedYesterday = importReminders({
      cards: input.cards.filter((c) => c.ownerId === userId), accounts: [],
      batches: (input.batches ?? []).filter((b) => b.ownerId === userId), today: input.today,
    }).filter((r) => r.kind === 'card' && r.since === yesterday).map((r) => r.name)
    const msg = reminderMessage(remindersFor({ bills, paidKeys, invoices, today: input.today, shortfall, closedYesterday }))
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
