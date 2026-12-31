import { daysInMonth, type IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { cardEffect } from './rules'
import { installmentChains } from './installmentChains'
import type { Tx } from './types'

const pad = (n: number) => n.toString().padStart(2, '0')
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const dayIn = (ym: YearMonth, day: number) => {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return ymd(y, m, Math.min(day, daysInMonth(y, m)))
}
const lastDay = (ym: YearMonth) => dayIn(ym, 31)

// ----------------------------------------------------------------------------
// Orçamento
// ----------------------------------------------------------------------------
export interface BudgetStatus {
  spent: Cents
  limit: Cents
  pct: number
  level: 'ok' | 'warn' | 'over'
  remaining: Cents
  /** Quanto dá para gastar por dia até o fim do mês (só no mês em andamento; inclui hoje) */
  perDay: Cents | null
}

export function budgetStatus(spent: Cents, limit: Cents, month: YearMonth, today: IsoDate): BudgetStatus {
  const pct = limit > 0 ? (spent / limit) * 100 : 0
  const remaining = limit - spent
  let perDay: Cents | null = null
  if (monthOf(today) === month) {
    const daysLeft = Number(lastDay(month).slice(8)) - Number(today.slice(8)) + 1
    perDay = remaining > 0 ? Math.floor(remaining / daysLeft) : 0
  }
  return { spent, limit, pct, level: pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok', remaining, perDay }
}

export interface BudgetPace {
  /** Parte do limite já usada (%) */
  pct: number
  /** Parte do mês que já passou (%): a marca de "hoje" na barra */
  todayPct: number
  /** Cor da barra: verde abaixo de 80%, laranja até 100%, vermelha acima */
  tone: 'ok' | 'warn' | 'bad'
  /** Quanto daria no fim do mês no ritmo de agora */
  projected: Cents
  /** Perto do limite: já usou 80% ou, no ritmo atual, passa do limite até o fim do mês */
  near: boolean
  over: boolean
}

/** Ritmo do orçamento no dia `day` de um mês com `days` dias (mês fechado: day = days). */
export function budgetPace(spent: Cents, limit: Cents, day: number, days: number): BudgetPace {
  const pct = limit > 0 ? (spent / limit) * 100 : 0
  const todayPct = Math.round((Math.min(day, days) / days) * 100)
  const over = spent > limit
  const projected = day > 0 ? Math.round((spent * days) / Math.min(day, days)) : spent
  const tone = over ? 'bad' : pct >= 80 ? 'warn' : 'ok'
  return { pct, todayPct, tone, projected, over, near: !over && limit > 0 && (pct >= 80 || projected > limit) }
}

/** Semanas do mês para o calendário, começando na segunda; dias de fora do mês = null. */
export function monthGrid(month: YearMonth): (IsoDate | null)[][] {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const total = daysInMonth(y, m)
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
  const cells: (IsoDate | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: total }, (_, i) => ymd(y, m, i + 1))]
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: (IsoDate | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/**
 * Limite sugerido = média dos últimos `n` meses completos COM dados, arredondada para cima em R$ 10.
 * Sem histórico, não sugere (null).
 */
export function suggestLimit(monthly: Map<YearMonth, Cents>, current: YearMonth, dataMonths: Set<YearMonth>, n = 3): Cents | null {
  const used: Cents[] = []
  for (let k = 1; k <= 12 && used.length < n; k++) {
    const m = shiftMonth(current, -k)
    if (dataMonths.has(m)) used.push(monthly.get(m) ?? 0)
  }
  if (used.length === 0) return null
  const avg = used.reduce((s, v) => s + v, 0) / used.length
  if (avg <= 0) return null
  return Math.ceil(avg / 1000) * 1000
}

// ----------------------------------------------------------------------------
// Contas a pagar
// ----------------------------------------------------------------------------
export interface Bill {
  id: string
  firstDue: IsoDate
  recurrence: 'none' | 'monthly' | 'yearly'
  endDate: IsoDate | null
  amountCents: Cents
  /** Paga no cartão: já entra na fatura, então não desconta do disponível */
  onCard: boolean
  archived: boolean
}

/** Vencimentos entre `from` e `to` (inclusive). Dia 31 em mês curto vira o último dia. */
export function occurrences(b: Bill, from: IsoDate, to: IsoDate): IsoDate[] {
  const out: IsoDate[] = []
  const day = Number(b.firstDue.slice(8))
  const step = b.recurrence === 'yearly' ? 12 : 1
  let ym = monthOf(b.firstDue)
  for (let i = 0; i < 600; i++) {
    const d = dayIn(ym, day)
    if (d > to || (b.endDate && d > b.endDate)) break
    if (d >= from) out.push(d)
    if (b.recurrence === 'none') break
    ym = shiftMonth(ym, step)
  }
  return out
}

export type BillState = 'paid' | 'overdue' | 'today' | 'upcoming'

export function billState(due: IsoDate, paid: boolean, today: IsoDate): BillState {
  if (paid) return 'paid'
  if (due < today) return 'overdue'
  if (due === today) return 'today'
  return 'upcoming'
}

export interface BillOccurrence { billId: string; due: IsoDate; state: BillState; amountCents: Cents }

/**
 * Contas não pagas até o fim do mês de hoje (inclusive atrasadas de até 12 meses).
 * `paidKeys` = "billId|aaaa-mm-dd".
 */
export function openOccurrences(bills: Bill[], paidKeys: Set<string>, today: IsoDate, until?: IsoDate): BillOccurrence[] {
  const from = shiftMonth(monthOf(today), -12) + '-01'
  const to = until ?? lastDay(monthOf(today))
  const out: BillOccurrence[] = []
  for (const b of bills) {
    if (b.archived) continue
    for (const due of occurrences(b, from, to)) {
      const paid = paidKeys.has(`${b.id}|${due}`)
      if (!paid) out.push({ billId: b.id, due, state: billState(due, false, today), amountCents: b.amountCents })
    }
  }
  return out.sort((a, c) => a.due.localeCompare(c.due))
}

/** Regra 9: soma das contas a pagar até o fim do mês, sem as pagas no cartão (já estão na fatura). */
export function billsDueThisMonth(bills: Bill[], paidKeys: Set<string>, today: IsoDate): Cents {
  const byId = new Map(bills.map((b) => [b.id, b]))
  return openOccurrences(bills, paidKeys, today)
    .filter((o) => !byId.get(o.billId)?.onCard)
    .reduce((s, o) => s + o.amountCents, 0)
}

// ----------------------------------------------------------------------------
// Faturas do cartão
// ----------------------------------------------------------------------------
export interface Invoice {
  /** Mês em que a fatura fecha */
  month: YearMonth
  closing: IsoDate
  due: IsoDate
  total: Cents
  paid: Cents
  state: 'open' | 'closed' | 'paid' | 'future'
}

/** Em qual fatura (mês de fechamento) cai uma compra. Compra no dia do fechamento entra na fatura que fecha. */
export function invoiceMonthOf(date: IsoDate, closingDay: number): YearMonth {
  const ym = monthOf(date)
  return date <= dayIn(ym, closingDay) ? ym : shiftMonth(ym, 1)
}

/** Mês (do fechamento) da fatura que vence em `due`. */
export function invoiceMonthFromDue(due: IsoDate, closingDay: number, dueDay: number): YearMonth {
  const m = monthOf(due)
  return dueDay > closingDay ? m : shiftMonth(m, -1)
}

export function invoiceDue(month: YearMonth, closingDay: number, dueDay: number): IsoDate {
  // Vencimento depois do fechamento: no mesmo mês se o dia for maior; senão no mês seguinte.
  return dueDay > closingDay ? dayIn(month, dueDay) : dayIn(shiftMonth(month, 1), dueDay)
}

/**
 * Faturas de um cartão: compras e estornos agrupados pelo ciclo; pagamentos abatem as faturas
 * fechadas mais antigas primeiro. Parcelas futuras já lançadas aparecem como faturas futuras.
 */
export function cardInvoices(txs: Tx[], card: { id: string; closingDay: number; dueDay: number }, today: IsoDate): Invoice[] {
  const totals = new Map<YearMonth, Cents>()
  const directed = new Map<YearMonth, Cents>()
  let payments = 0
  for (const t of txs) {
    if (t.cardId !== card.id) continue
    const due = t.invoiceDue ?? null
    if (t.kind === 'card_payment') {
      if (due) {
        const m = invoiceMonthFromDue(due, card.closingDay, card.dueDay)
        directed.set(m, (directed.get(m) ?? 0) + t.amountCents)
      } else payments += t.amountCents
      continue
    }
    const v = cardEffect(t, card.id)
    if (v === 0) continue
    const m = invoiceMonthOfTx(t, card)
    totals.set(m, (totals.get(m) ?? 0) + v)
  }
  const current = invoiceMonthOf(today, card.closingDay)
  const months = [...totals.keys()].sort()
  // Pagamento dirigido paga só a sua fatura (o que sobra, ou o de fatura não importada, é descartado).
  const paidBy = new Map<YearMonth, Cents>()
  for (const m of months) paidBy.set(m, Math.min(Math.max(totals.get(m) ?? 0, 0), directed.get(m) ?? 0))
  return months.map((m) => {
    const total = totals.get(m) ?? 0
    const closing = dayIn(m, card.closingDay)
    let paid = paidBy.get(m) ?? 0
    if (m <= current) {
      const extra = Math.min(Math.max(total - paid, 0), payments)
      payments -= extra
      paid += extra
    }
    const state: Invoice['state'] = m > current ? 'future' : paid >= total ? 'paid' : m === current ? 'open' : 'closed'
    return { month: m, closing, due: invoiceDue(m, card.closingDay, card.dueDay), total, paid, state }
  })
}

/** Mês da fatura de um lançamento do cartão: pelo vencimento informado pelo banco, ou pela data da compra. */
export function invoiceMonthOfTx(t: Pick<Tx, 'date' | 'invoiceDue'>, card: { closingDay: number; dueDay: number }): YearMonth {
  return t.invoiceDue ? invoiceMonthFromDue(t.invoiceDue, card.closingDay, card.dueDay) : invoiceMonthOf(t.date, card.closingDay)
}

/** Dívida do cartão hoje: o que falta pagar das faturas fechadas e da aberta (as futuras não entram). */
export function invoiceDebt(txs: Tx[], card: { id: string; closingDay: number; dueDay: number }, today: IsoDate): Cents {
  return cardInvoices(txs, card, today)
    .filter((i) => i.state === 'open' || i.state === 'closed')
    .reduce((s, i) => s + Math.max(0, i.total - i.paid), 0)
}

// ----------------------------------------------------------------------------
// Parcelas futuras (próximos 12 meses)
// ----------------------------------------------------------------------------
export interface InstallmentPlan {
  key: string
  description: string
  amountCents: Cents
  /** Parcelas que ainda faltam a partir do mês que vem */
  remaining: number
  total: number
  lastMonth: YearMonth
  /** true quando as parcelas futuras foram estimadas a partir da última parcela importada */
  projected: boolean
}

/**
 * Valor já comprometido por mês com parcelas: usa as parcelas futuras já lançadas e,
 * quando só existe a parcela atual (ex.: importada "3/10"), projeta as que faltam com o mesmo valor.
 * Uma parcela real que já existe nunca é contada de novo.
 */
export function futureInstallments(txs: Tx[], today: IsoDate, horizon = 12): { byMonth: Map<YearMonth, Cents>; plans: InstallmentPlan[] } {
  const start = shiftMonth(monthOf(today), 1)
  const end = shiftMonth(monthOf(today), horizon)
  const byMonth = new Map<YearMonth, Cents>()
  const plans: InstallmentPlan[] = []
  // Parcelas da mesma compra juntas, mesmo com o nome escrito diferente em cada fatura (installmentChains)
  for (const c of installmentChains(txs, (t) => monthOf(t.date))) {
    const known = [...c.byNumber.entries()].sort((a, b) => a[0] - b[0])
    const monthsOf = new Map<number, YearMonth>()
    for (const [n, t] of known) monthsOf.set(n, monthOf(t.date))
    let projected = false
    for (let n = c.lastNum + 1; n <= c.total; n++) {
      monthsOf.set(n, shiftMonth(c.lastMonth, n - c.lastNum))
      projected = true
    }
    let remaining = 0
    for (const [n, m] of monthsOf) {
      if (m < start || m > end) continue
      const value = c.byNumber.get(n)?.amountCents ?? c.regularCents
      byMonth.set(m, (byMonth.get(m) ?? 0) + value)
      remaining++
    }
    const lastMonth = monthsOf.get(c.total) ?? c.lastMonth
    if (remaining > 0) plans.push({ key: c.key, description: c.description, amountCents: c.regularCents, remaining, total: c.total, lastMonth, projected })
  }
  plans.sort((a, b) => a.lastMonth.localeCompare(b.lastMonth))
  return { byMonth, plans }
}

/** Parcelas que terminam em cada um dos próximos `months` meses e quanto deixa de sair por mês depois delas. */
export function installmentEndings(plans: InstallmentPlan[], today: IsoDate, months = 6): { month: YearMonth; count: number; freedCents: Cents }[] {
  const from = shiftMonth(monthOf(today), 1)
  const to = shiftMonth(monthOf(today), months)
  const byMonth = new Map<YearMonth, { count: number; freedCents: Cents }>()
  for (const p of plans) {
    if (p.lastMonth < from || p.lastMonth > to) continue
    const cur = byMonth.get(p.lastMonth) ?? { count: 0, freedCents: 0 }
    byMonth.set(p.lastMonth, { count: cur.count + 1, freedCents: cur.freedCents + p.amountCents })
  }
  return [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, v]) => ({ month, ...v }))
}

// ----------------------------------------------------------------------------
// Metas
// ----------------------------------------------------------------------------
export interface GoalProgress { saved: Cents; pct: number; missing: Cents; monthsLeft: number | null; perMonth: Cents | null }

/** Quanto guardar por mês: o que falta dividido pelos meses até o prazo (contando o mês atual). */
export function goalProgress(target: Cents, contributions: Cents[], targetDate: IsoDate | null, today: IsoDate): GoalProgress {
  const saved = contributions.reduce((s, v) => s + v, 0)
  const missing = Math.max(0, target - saved)
  let monthsLeft: number | null = null
  let perMonth: Cents | null = null
  if (targetDate) {
    const [ty, tm, td] = targetDate.split('-').map(Number) as [number, number, number]
    const [y, m] = today.split('-').map(Number) as [number, number]
    // Conta o mês atual; o mês da meta só conta se ela não for no dia 1º (aí não sobra tempo de guardar nele)
    monthsLeft = Math.max(1, (ty - y) * 12 + (tm - m) + (td > 1 ? 1 : 0))
    perMonth = missing === 0 ? 0 : Math.ceil(missing / monthsLeft)
  }
  return { saved, pct: target > 0 ? Math.min(100, (saved / target) * 100) : 0, missing, monthsLeft, perMonth }
}

export type GoalBadge = 'done' | 'not_started' | 'late' | 'almost' | 'on_track'

/**
 * Selo da meta: alcançada; não começou (sem aporte); atrasada (prazo passou, ou os aportes dos últimos
 * 3 meses, em média, não chegam ao que o prazo pede por mês); quase lá (≥ 90%); no ritmo. Sem prazo e
 * abaixo de 90%: sem selo de ritmo (null).
 */
export function goalBadge(target: Cents, contributions: { date: IsoDate; cents: Cents }[], targetDate: IsoDate | null, today: IsoDate): GoalBadge | null {
  const p = goalProgress(target, contributions.map((c) => c.cents), targetDate, today)
  if (p.missing === 0) return 'done'
  if (p.saved <= 0) return 'not_started'
  if (targetDate && targetDate < today) return 'late'
  if (p.pct >= 90) return 'almost'
  if (p.perMonth === null) return null
  const from = shiftMonth(monthOf(today), -2) + '-01'
  const recent = contributions.filter((c) => c.date >= from && c.date <= today).reduce((s, c) => s + c.cents, 0) / 3
  return recent >= p.perMonth ? 'on_track' : 'late'
}

// ----------------------------------------------------------------------------
// Calendário (.ics)
// ----------------------------------------------------------------------------
export interface IcsBill { id: string; description: string; firstDue: IsoDate; recurrence: Bill['recurrence']; endDate: IsoDate | null; amountText: string }

function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Arquivo de calendário com um evento por conta (com repetição) e alerta 1 dia antes, às 9h. */
export function buildIcs(bills: IcsBill[], stamp: Date): string {
  const dt = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Controle Financeiro FW//PT-BR', 'CALSCALE:GREGORIAN']
  for (const b of bills) {
    const d = b.firstDue.replace(/-/g, '')
    const day = Number(b.firstDue.slice(8))
    lines.push('BEGIN:VEVENT', `UID:${b.id}@controle-financeiro`, `DTSTAMP:${dt}`, `DTSTART;VALUE=DATE:${d}`,
      `SUMMARY:${icsEscape(`Vence: ${b.description} (${b.amountText})`)}`)
    if (b.recurrence !== 'none') {
      const until = b.endDate ? `;UNTIL=${b.endDate.replace(/-/g, '')}` : ''
      // Dias 29–31: o maior dia existente entre 28 e o dia escolhido (fevereiro cai no último dia)
      const monthly = day >= 29
        ? `FREQ=MONTHLY;BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1`
        : `FREQ=MONTHLY;BYMONTHDAY=${day}`
      lines.push(`RRULE:${b.recurrence === 'monthly' ? monthly : 'FREQ=YEARLY'}${until}`)
    }
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(`Amanhã vence ${b.description}`)}`, 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}

/**
 * Meta para o Início: das não arquivadas e não concluídas, a de data mais próxima; sem nenhuma com data,
 * a mais adiantada (maior %).
 */
export function nearestGoal<G extends { id: string; targetCents: Cents; targetDate: IsoDate | null; archived: boolean }>(
  goals: readonly G[], contributions: ReadonlyMap<string, Cents[]>, today: IsoDate,
): { goal: G; progress: GoalProgress } | null {
  const open = goals
    .filter((g) => !g.archived)
    .map((goal) => ({ goal, progress: goalProgress(goal.targetCents, contributions.get(goal.id) ?? [], goal.targetDate, today) }))
    .filter((x) => x.progress.missing > 0)
  const dated = open.filter((x) => x.goal.targetDate !== null).sort((a, b) => (a.goal.targetDate ?? '').localeCompare(b.goal.targetDate ?? ''))
  if (dated[0]) return dated[0]
  return [...open].sort((a, b) => b.progress.pct - a.progress.pct)[0] ?? null
}
