/**
 * Lançamentos por origem: Consolidado (tudo), Conta corrente (conta corrente e dinheiro) e Cartões (por fatura).
 * Funções puras.
 */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, type YearMonth } from '../lib/months'
import { cardInvoices, invoiceDue, invoiceMonthOf, invoiceMonthOfTx } from './planning'
import type { Tx } from './types'

export type Origin = 'all' | 'account' | 'cards'
export interface CardCycle { id: string; closingDay: number; dueDay: number }

/** O lançamento aparece nesta origem? `accountTypes`: id da conta → tipo (checking, cash, savings, investment). */
export function inOrigin(t: Pick<Tx, 'accountId' | 'cardId' | 'kind'>, origin: Origin, accountTypes: ReadonlyMap<string, string>): boolean {
  if (origin === 'all') return true
  if (origin === 'cards') return t.cardId !== null
  // Conta corrente: o que passou pela conta (o pagamento da fatura saiu dela; a compra no cartão, não)
  if (t.accountId === null) return false
  if (t.cardId !== null && t.kind !== 'card_payment') return false
  const type = accountTypes.get(t.accountId)
  return type === 'checking' || type === 'cash'
}

/** Mês de vencimento da fatura em que o lançamento do cartão entra. */
export function dueMonthOfTx(t: Pick<Tx, 'date' | 'invoiceDue'>, card: CardCycle): YearMonth {
  return monthOf(invoiceDue(invoiceMonthOfTx(t, card), card.closingDay, card.dueDay))
}

export interface InvoiceView { rows: Tx[]; purchases: Cents; credits: Cents; total: Cents; paid: Cents }

/** Linhas e totais da fatura que vence em `dueMonth` (de um cartão ou, com `cardId` nulo, de todos). */
export function invoiceView(txs: Tx[], cards: CardCycle[], dueMonth: YearMonth, cardId: string | null, today: IsoDate): InvoiceView {
  const chosen = cards.filter((c) => cardId === null || c.id === cardId)
  const byId = new Map(chosen.map((c) => [c.id, c]))
  const rows: Tx[] = []
  let purchases = 0
  let credits = 0
  for (const t of txs) {
    const card = t.cardId ? byId.get(t.cardId) : undefined
    if (!card || dueMonthOfTx(t, card) !== dueMonth) continue
    rows.push(t)
    if (t.kind === 'expense') purchases += t.amountCents
    else if (t.kind === 'refund') credits += t.amountCents
  }
  let paid = 0
  for (const c of chosen) {
    for (const i of cardInvoices(txs, c, today)) if (monthOf(i.due) === dueMonth) paid += i.paid
  }
  return { rows, purchases, credits, total: purchases - credits, paid }
}

/** Fatura mostrada ao abrir: a aberta (do ciclo de hoje) que vence primeiro. */
export function defaultDueMonth(cards: CardCycle[], today: IsoDate): YearMonth {
  const months = cards.map((c) => monthOf(invoiceDue(invoiceMonthOf(today, c.closingDay), c.closingDay, c.dueDay))).sort()
  return months[0] ?? monthOf(today)
}
