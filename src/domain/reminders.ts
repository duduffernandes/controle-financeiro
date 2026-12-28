import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { occurrences, type Bill } from './planning'

/** `other`: não é um vencimento (saldo que não cobre, hora de importar) */
export interface Reminder { text: string; due: IsoDate; other?: true }

const tomorrowOf = (d: IsoDate): IsoDate => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

/**
 * Lembretes de uma pessoa para hoje: contas e faturas que vencem hoje ou amanhã e ainda não foram pagas.
 * O texto nunca leva valores (a notificação aparece na tela bloqueada).
 */
export function remindersFor({ bills, paidKeys, invoices, today, shortfall = null, closedYesterday = [] }: {
  bills: (Bill & { description: string })[]
  paidKeys: ReadonlySet<string>
  invoices: { cardName: string; due: IsoDate; remaining: Cents }[]
  today: IsoDate
  /** O saldo pode não cobrir algo (cashflow); lembra só a até 3 dias */
  shortfall?: { date: IsoDate; title: string } | null
  /** Cartões cuja fatura fechou ontem: hora de importar */
  closedYesterday?: string[]
}): Reminder[] {
  const tomorrow = tomorrowOf(today)
  const when = (d: IsoDate) => (d === today ? 'hoje' : 'amanhã')
  const out: Reminder[] = []
  const notice: Reminder[] = []
  if (shortfall && shortfall.date <= tomorrowOf(tomorrowOf(tomorrow))) {
    const [, m, d] = shortfall.date.split('-')
    notice.push({ text: `O saldo pode não cobrir ${shortfall.title} em ${d}/${m}`, due: today, other: true })
  }
  for (const name of closedYesterday) notice.push({ text: `A fatura do cartão ${name} fechou: hora de importar`, due: today, other: true })
  for (const b of bills) {
    if (b.archived) continue
    for (const due of occurrences(b, today, tomorrow)) {
      if (!paidKeys.has(`${b.id}|${due}`)) out.push({ text: `${b.description} vence ${when(due)}`, due })
    }
  }
  for (const i of invoices) {
    if (i.remaining > 0 && (i.due === today || i.due === tomorrow)) out.push({ text: `Fatura ${i.cardName} vence ${when(i.due)}`, due: i.due })
  }
  return [...notice, ...out.sort((a, b) => a.due.localeCompare(b.due) || a.text.localeCompare(b.text))]
}

/** Uma notificação por pessoa por dia. */
export function reminderMessage(list: readonly Reminder[]): { title: string; body: string } | null {
  const [first] = list
  if (!first) return null
  if (list.length === 1) return { title: first.text, body: 'Toque para abrir o Controle Financeiro.' }
  const title = list.some((r) => r.other) ? `${String(list.length)} avisos do Controle Financeiro` : `${String(list.length)} contas vencem hoje ou amanhã`
  return { title, body: list.map((r) => r.text).join(' · ') }
}
