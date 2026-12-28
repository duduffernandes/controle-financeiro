import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { occurrences, type Bill } from './planning'

export interface Reminder { text: string; due: IsoDate }

const tomorrowOf = (d: IsoDate): IsoDate => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

/**
 * Lembretes de uma pessoa para hoje: contas e faturas que vencem hoje ou amanhã e ainda não foram pagas.
 * O texto nunca leva valores (a notificação aparece na tela bloqueada).
 */
export function remindersFor({ bills, paidKeys, invoices, today }: {
  bills: (Bill & { description: string })[]
  paidKeys: ReadonlySet<string>
  invoices: { cardName: string; due: IsoDate; remaining: Cents }[]
  today: IsoDate
}): Reminder[] {
  const tomorrow = tomorrowOf(today)
  const when = (d: IsoDate) => (d === today ? 'hoje' : 'amanhã')
  const out: Reminder[] = []
  for (const b of bills) {
    if (b.archived) continue
    for (const due of occurrences(b, today, tomorrow)) {
      if (!paidKeys.has(`${b.id}|${due}`)) out.push({ text: `${b.description} vence ${when(due)}`, due })
    }
  }
  for (const i of invoices) {
    if (i.remaining > 0 && (i.due === today || i.due === tomorrow)) out.push({ text: `Fatura ${i.cardName} vence ${when(i.due)}`, due: i.due })
  }
  return out.sort((a, b) => a.due.localeCompare(b.due) || a.text.localeCompare(b.text))
}

/** Uma notificação por pessoa por dia. */
export function reminderMessage(list: readonly Reminder[]): { title: string; body: string } | null {
  const [first] = list
  if (!first) return null
  if (list.length === 1) return { title: first.text, body: 'Toque para abrir o Controle Financeiro.' }
  return { title: `${String(list.length)} contas vencem hoje ou amanhã`, body: list.map((r) => r.text).join(' · ') }
}
