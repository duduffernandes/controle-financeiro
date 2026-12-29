/**
 * Lançamentos por origem: Consolidado (tudo), Conta corrente (conta corrente e dinheiro) e Cartões (por fatura).
 * Funções puras.
 */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { cardInvoices, invoiceDue, invoiceMonthOf, invoiceMonthOfTx } from './planning'
import { accountEffect } from './rules'
import { balanceAt } from './dashboard'
import type { Account, Tx } from './types'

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
export function dueMonthOfTx(t: Pick<Tx, 'date' | 'invoiceDue'> & { kind?: Tx['kind'] }, card: CardCycle): YearMonth {
  // Pagamento sem vencimento informado paga a última fatura que já tinha fechado no dia do pagamento
  const cycle = t.kind === 'card_payment' && !t.invoiceDue ? shiftMonth(invoiceMonthOf(t.date, card.closingDay), -1) : invoiceMonthOfTx(t, card)
  return monthOf(invoiceDue(cycle, card.closingDay, card.dueDay))
}

/** Entradas e saídas de dinheiro nas contas corrente/dinheiro (o que de fato entrou e saiu delas). */
export function accountFlow(txs: Tx[], accountTypes: ReadonlyMap<string, string>): { income: Cents; spending: Cents } {
  const ids = [...accountTypes].filter(([, type]) => type === 'checking' || type === 'cash').map(([id]) => id)
  let income = 0
  let spending = 0
  for (const t of txs) {
    const net = ids.reduce((s, id) => s + accountEffect(t, id), 0)
    if (net > 0) income += net
    else spending -= net
  }
  return { income, spending }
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

/**
 * Total de um dia na lista de Lançamentos. Transferência não conta. O pagamento da fatura só conta em
 * "Conta corrente" (é dinheiro saindo da conta); no Consolidado e em Cartões as compras do cartão já
 * estão no dia em que foram feitas, e somar o pagamento contaria o mesmo gasto duas vezes.
 */
export function dayTotal(txs: Pick<Tx, 'kind' | 'amountCents' | 'direction'>[], origin: 'all' | 'account' | 'cards'): Cents {
  let total = 0
  for (const t of txs) {
    if (t.kind === 'transfer' || (t.kind === 'card_payment' && origin !== 'account')) continue
    const inflow = t.kind === 'income' || t.kind === 'refund' || (t.kind === 'settlement' && t.direction === 'in')
    total += inflow ? t.amountCents : -t.amountCents
  }
  return total
}

/** Saldo das contas correntes no fim de cada dia pedido (como no extrato do banco). Sem conta, mapa vazio. */
export function dayBalances(accounts: Account[], txs: Tx[], dates: IsoDate[]): Map<IsoDate, Cents> {
  const out = new Map<IsoDate, Cents>()
  if (accounts.length === 0) return out
  for (const d of dates) out.set(d, accounts.reduce((s, a) => s + balanceAt(a, txs, d), 0))
  return out
}
