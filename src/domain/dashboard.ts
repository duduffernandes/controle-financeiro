/**
 * Números do painel inicial. Toda comparação com a média é JUSTA: o mês (ou ciclo de fatura) em
 * andamento é comparado com os anteriores ATÉ O MESMO PONTO, e meses sem dados ficam fora.
 */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { cutoffDate } from './average'
import { invoiceDue, invoiceMonthOf, invoiceMonthOfTx } from './planning'
import { accountEffect, cardEffect } from './rules'
import type { Account, Tx } from './types'

export type Verdict = 'above' | 'below' | 'within'

export interface VsAverage {
  current: Cents
  average: Cents | null
  diff: Cents | null
  /** null quando não há média ou ela é zero */
  pct: number | null
  verdict: Verdict | null
  /** Quantos períodos entraram na média */
  periods: number
}

/** Mesmo critério da tela inicial: entre −5% e +5% é "dentro da média". */
export function verdictOf(current: Cents, average: Cents | null, periods: number): VsAverage {
  if (average === null || periods === 0) return { current, average: null, diff: null, pct: null, verdict: null, periods: 0 }
  const diff = current - average
  const pct = average !== 0 ? (diff / Math.abs(average)) * 100 : null
  const verdict: Verdict = pct === null ? (diff > 0 ? 'above' : diff < 0 ? 'below' : 'within') : Math.abs(pct) <= 5 ? 'within' : pct > 0 ? 'above' : 'below'
  return { current, average, diff, pct, verdict, periods }
}

const iso = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (date: IsoDate, n: number) => iso(new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000))
const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

// ----------------------------------------------------------------------------
// Saldo da conta corrente
// ----------------------------------------------------------------------------

/**
 * Saldo em qualquer data, inclusive ANTES da data de referência
 * (referência − o que aconteceu entre a data e a referência).
 */
export function balanceAt(account: Account, txs: Tx[], date: IsoDate): Cents {
  let total = account.referenceBalanceCents
  for (const t of txs) {
    if (date >= account.referenceDate) {
      if (t.date > account.referenceDate && t.date <= date) total += accountEffect(t, account.id)
    } else if (t.date > date && t.date <= account.referenceDate) {
      total -= accountEffect(t, account.id)
    }
  }
  return total
}

/** Saldo somado das contas, dia a dia, de `from` até `to` (inclusive). */
export function dailyBalances(accounts: Account[], txs: Tx[], from: IsoDate, to: IsoDate): { date: IsoDate; cents: Cents }[] {
  const start = accounts.reduce((s, a) => s + balanceAt(a, txs, from), 0)
  const delta = new Map<IsoDate, Cents>()
  for (const t of txs) {
    if (t.date <= from || t.date > to) continue
    let v = 0
    for (const a of accounts) v += accountEffect(t, a.id)
    if (v !== 0) delta.set(t.date, (delta.get(t.date) ?? 0) + v)
  }
  const out: { date: IsoDate; cents: Cents }[] = []
  let cur = start
  for (let d = from, i = 0; d <= to && i < 800; d = addDays(d, 1), i++) {
    if (d !== from) cur += delta.get(d) ?? 0
    out.push({ date: d, cents: cur })
  }
  return out
}

/**
 * Saldo de hoje contra a média do saldo NO MESMO DIA dos meses anteriores (só meses com dados).
 * Acima da média é bom.
 */
export function balanceVsAverage(accounts: Account[], txs: Tx[], today: IsoDate, dataMonths: Set<YearMonth>, window = 3): VsAverage & { months: YearMonth[] } {
  const current = accounts.reduce((s, a) => s + balanceAt(a, txs, today), 0)
  const day = Number(today.slice(8, 10))
  const months: YearMonth[] = []
  for (let k = 1; k <= window; k++) {
    const m = shiftMonth(monthOf(today), -k)
    if (dataMonths.has(m)) months.push(m)
  }
  if (months.length === 0) return { ...verdictOf(current, null, 0), months }
  const avg = Math.round(months.reduce((s, m) => s + accounts.reduce((t, a) => t + balanceAt(a, txs, cutoffDate(m, day)), 0), 0) / months.length)
  return { ...verdictOf(current, avg, months.length), months }
}

// ----------------------------------------------------------------------------
// Faturas por cartão
// ----------------------------------------------------------------------------
export interface CardLite { id: string; closingDay: number; dueDay: number }

/** Primeiro dia do ciclo da fatura que fecha no mês `m` (dia seguinte ao fechamento anterior). */
export function cycleStart(m: YearMonth, closingDay: number): IsoDate {
  return addDays(cutoffDate(shiftMonth(m, -1), closingDay), 1)
}

/**
 * Compras − estornos da fatura que fecha no mês `m` (pelo vencimento informado pelo banco, quando houver),
 * opcionalmente só as datadas até `upToDays` dias depois do início do ciclo.
 */
function cycleTotal(txs: Tx[], card: CardLite, m: YearMonth, upToDays?: number): Cents {
  const limit = upToDays === undefined ? null : addDays(cycleStart(m, card.closingDay), upToDays)
  let s = 0
  for (const t of txs) {
    if (t.cardId !== card.id || t.kind === 'card_payment') continue
    if (invoiceMonthOfTx(t, card) !== m) continue
    if (limit && t.date > limit) continue
    s += cardEffect(t, card.id)
  }
  return s
}

export interface CardSummary {
  /** Fatura em aberto (mês em que fecha) */
  month: YearMonth
  closing: IsoDate
  due: IsoDate
  /** Total da fatura aberta até agora (inclui parcelas já lançadas para este ciclo) */
  total: Cents
  /** Dias do ciclo já passados */
  elapsedDays: number
  /** Comparação justa: até hoje × mesmos dias do ciclo das faturas anteriores */
  vs: VsAverage
  /** Faturas fechadas anteriores (mais antiga primeiro), com o total do ciclo inteiro */
  history: { month: YearMonth; total: Cents }[]
  /** Média das faturas fechadas usadas (ciclo inteiro) */
  fullAverage: Cents | null
}

export function cardSummary(txs: Tx[], card: CardLite, today: IsoDate, window = 3, historyLength = 6): CardSummary {
  const month = invoiceMonthOf(today, card.closingDay)
  const start = cycleStart(month, card.closingDay)
  const elapsedDays = daysBetween(start, today)
  const withData = new Set<YearMonth>()
  // Pagamento não é fatura: pagar uma fatura não importada não cria um mês com dados
  for (const t of txs) if (t.cardId === card.id && t.kind !== 'card_payment') withData.add(invoiceMonthOfTx(t, card))

  const previous: YearMonth[] = []
  for (let k = 1; k <= window; k++) {
    const m = shiftMonth(month, -k)
    if (withData.has(m)) previous.push(m)
  }
  const toDateNow = cycleTotal(txs, card, month, elapsedDays)
  const avgToDate = previous.length ? Math.round(previous.reduce((s, m) => s + cycleTotal(txs, card, m, elapsedDays), 0) / previous.length) : null
  const fullAverage = previous.length ? Math.round(previous.reduce((s, m) => s + cycleTotal(txs, card, m), 0) / previous.length) : null

  const history: { month: YearMonth; total: Cents }[] = []
  for (let k = historyLength; k >= 1; k--) {
    const m = shiftMonth(month, -k)
    if (withData.has(m)) history.push({ month: m, total: cycleTotal(txs, card, m) })
  }
  return {
    month, closing: cutoffDate(month, card.closingDay), due: invoiceDue(month, card.closingDay, card.dueDay),
    total: cycleTotal(txs, card, month), elapsedDays,
    vs: { ...verdictOf(toDateNow, avgToDate, previous.length) },
    history, fullAverage,
  }
}

// ----------------------------------------------------------------------------
// Séries mensais (cartões de resumo e gráfico de colunas)
// ----------------------------------------------------------------------------

/**
 * Valor do mês em andamento até hoje contra a média dos `window` meses anteriores com dados, até o
 * mesmo dia; e a série dos últimos `length` meses completos (com dados) para o gráfico.
 */
export function monthSeries(valueUpTo: (m: YearMonth, day: number) => Cents, today: IsoDate, dataMonths: Set<YearMonth>, window = 3, length = 6) {
  const thisMonth = monthOf(today)
  const day = Number(today.slice(8, 10))
  const used: YearMonth[] = []
  for (let k = 1; k <= window; k++) {
    const m = shiftMonth(thisMonth, -k)
    if (dataMonths.has(m)) used.push(m)
  }
  const current = valueUpTo(thisMonth, day)
  const avg = used.length ? Math.round(used.reduce((s, m) => s + valueUpTo(m, day), 0) / used.length) : null
  const fullAvg = used.length ? Math.round(used.reduce((s, m) => s + valueUpTo(m, 31), 0) / used.length) : null
  const history: { month: YearMonth; cents: Cents | null }[] = []
  for (let k = length; k >= 1; k--) {
    const m = shiftMonth(thisMonth, -k)
    history.push({ month: m, cents: dataMonths.has(m) ? valueUpTo(m, 31) : null })
  }
  return { vs: verdictOf(current, avg, used.length), fullAverage: fullAvg, history, day }
}

// ----------------------------------------------------------------------------
// Saldo previsto para o fim do mês (estimativa)
// ----------------------------------------------------------------------------

/**
 * Saldo previsto = saldo de hoje (corrente + dinheiro) + receita que ainda costuma entrar
 * − contas até o fim do mês − faturas que vencem até o fim do mês (não pagas).
 * Receita esperada = o que falta entrar das entradas previstas (`plannedIncomeRest`, quando a pessoa cadastrou alguma)
 * ou, sem elas, max(0, média de receita dos meses completos com dados − o que já entrou neste mês).
 */
export function projectedBalance(p: {
  balance: Cents; incomeThisMonth: Cents; incomeAverageFullMonth: Cents | null; billsDueRest: Cents; invoicesDueRest: Cents
  plannedIncomeRest?: Cents | null
}): { projected: Cents; expectedIncome: Cents } {
  const expectedIncome = p.plannedIncomeRest ?? Math.max(0, (p.incomeAverageFullMonth ?? 0) - p.incomeThisMonth)
  return { projected: p.balance + expectedIncome - p.billsDueRest - p.invoicesDueRest, expectedIncome }
}

// ----------------------------------------------------------------------------
// Próximos 30 dias: contas e faturas numa lista só
// ----------------------------------------------------------------------------

export interface Upcoming {
  key: string
  date: IsoDate
  title: string
  subtitle: string
  amount: Cents
  kind: 'bill' | 'invoice'
  state: 'overdue' | 'today' | 'soon' | 'upcoming'
  /** Quantas faturas atrasadas do mesmo cartão estão juntas nesta linha (padrão 1) */
  count?: number
}

function stateOf(date: IsoDate, today: IsoDate): Upcoming['state'] {
  if (date < today) return 'overdue'
  if (date === today) return 'today'
  return date <= addDays(today, 3) ? 'soon' : 'upcoming'
}

/** Atrasadas + o que vence de hoje até daqui a 30 dias, em ordem de data. Fatura zerada fica fora. */
export function next30Days(p: {
  today: IsoDate
  bills: { billId: string; due: IsoDate; amountCents: Cents; title: string; subtitle: string }[]
  invoices: { cardId: string; cardName: string; due: IsoDate; amount: Cents; state: string }[]
}): Upcoming[] {
  const until = addDays(p.today, 30)
  const out: Upcoming[] = []
  for (const b of p.bills) {
    if (b.due > until) continue
    out.push({ key: `bill:${b.billId}|${b.due}`, date: b.due, title: b.title, subtitle: b.subtitle, amount: b.amountCents, kind: 'bill', state: stateOf(b.due, p.today) })
  }
  // Faturas atrasadas do mesmo cartão viram uma linha só (soma, data mais antiga, quantidade)
  const late = new Map<string, Upcoming>()
  for (const i of [...p.invoices].sort((a, b) => a.due.localeCompare(b.due))) {
    if (i.amount <= 0 || i.due > until) continue
    const state = stateOf(i.due, p.today)
    const prev = late.get(i.cardId)
    if (state === 'overdue' && prev) {
      const count = (prev.count ?? 1) + 1
      Object.assign(prev, { amount: prev.amount + i.amount, count, subtitle: `${count} faturas atrasadas` })
      continue
    }
    const u: Upcoming = { key: `invoice:${i.cardId}|${i.due}`, date: i.due, title: `Fatura ${i.cardName}`, subtitle: i.state === 'open' ? 'Fatura aberta' : 'Fatura fechada',
      amount: i.amount, kind: 'invoice', state }
    if (state === 'overdue') late.set(i.cardId, u)
    out.push(u)
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
}

/** Gasto de uma categoria (chaves: o grupo e as subcategorias) em cada um dos `n` meses até `end`, com zeros. */
export function categoryMonths(
  rows: readonly { date: IsoDate; cents: Cents; categoryId: string | null }[], keys: ReadonlySet<string>, end: YearMonth, n: number,
): { month: YearMonth; cents: Cents }[] {
  const months = Array.from({ length: n }, (_, i) => shiftMonth(end, i - n + 1))
  const sums = new Map<YearMonth, Cents>(months.map((m) => [m, 0]))
  for (const r of rows) {
    if (r.categoryId === null || !keys.has(r.categoryId)) continue
    const m = monthOf(r.date)
    const cur = sums.get(m)
    if (cur !== undefined) sums.set(m, cur + r.cents)
  }
  return months.map((month) => ({ month, cents: sums.get(month) ?? 0 }))
}
