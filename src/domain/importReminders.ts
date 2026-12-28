/** Lembrete para importar: fatura que fechou e ainda não foi importada; extrato da conta parado há mais de 7 dias. Pura. */
import { todayInSaoPaulo, type IsoDate } from '../lib/dates'
import { monthOf, shiftMonth } from '../lib/months'
import { cutoffDate } from './average'

export interface ImportReminder { key: string; kind: 'card' | 'account'; name: string; since: IsoDate }
export interface ReminderBatch { cardId: string | null; accountId: string | null; createdAt: string; periodEnd: IsoDate | null }

const ACCOUNT_DAYS = 7

/** Data do último fechamento ANTES de hoje (no dia do fechamento a fatura ainda está fechando). */
export function lastClosing(closingDay: number, today: IsoDate): IsoDate {
  const here = cutoffDate(monthOf(today), closingDay)
  return here < today ? here : cutoffDate(shiftMonth(monthOf(today), -1), closingDay)
}

const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

/** Só lembra de cartões e contas que a pessoa já importou alguma vez (quem lança à mão não recebe lembrete). */
export function importReminders({ cards, accounts, batches, today }: {
  cards: { id: string; nickname: string; closingDay: number; archived: boolean }[]
  accounts: { id: string; nickname: string; type: string; archived: boolean }[]
  batches: ReminderBatch[]
  today: IsoDate
}): ImportReminder[] {
  const out: ImportReminder[] = []
  const dayOf = (b: ReminderBatch) => todayInSaoPaulo(new Date(b.createdAt))
  for (const c of cards) {
    if (c.archived) continue
    const mine = batches.filter((b) => b.cardId === c.id)
    if (mine.length === 0) continue
    const close = lastClosing(c.closingDay, today)
    if (mine.some((b) => dayOf(b) > close || (b.periodEnd !== null && b.periodEnd >= close))) continue
    out.push({ key: `import:card:${c.id}|${close}`, kind: 'card', name: c.nickname, since: close })
  }
  for (const a of accounts) {
    if (a.archived || (a.type !== 'checking' && a.type !== 'cash')) continue
    const last = batches.filter((b) => b.accountId === a.id).map(dayOf).sort().pop()
    if (!last || daysBetween(last, today) <= ACCOUNT_DAYS) continue
    out.push({ key: `import:account:${a.id}`, kind: 'account', name: a.nickname, since: last })
  }
  return out
}
