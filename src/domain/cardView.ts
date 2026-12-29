/**
 * Planejar → Parcelas e faturas, por cartão. Tudo contado pela fatura em que cai (mês do VENCIMENTO),
 * igual a Lançamentos → Cartões. Funções puras.
 */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { verdictOf, type VsAverage } from './dashboard'
import { dueMonthOfTx, type CardCycle } from './ledgerView'
import { cardInvoices, invoiceDue, invoiceMonthOf, type Invoice } from './planning'
import { merchantKey } from './suggest'
import type { Tx } from './types'

export interface CardPlan {
  key: string
  description: string
  amountCents: Cents
  total: number
  /** Parcelas já faturadas (até a fatura aberta, inclusive) */
  billed: number
  /** Parcelas nas próximas faturas (depois da aberta) */
  remaining: number
  lastDueMonth: YearMonth
  remainingCents: Cents
  /** Alguma parcela futura foi estimada pela última importada */
  projected: boolean
}

export interface CardOverview {
  openDueMonth: YearMonth
  invoices: (Invoice & { vs: VsAverage })[]
  plans: CardPlan[]
  /** Parcelas das 12 faturas depois da aberta */
  upcoming: { dueMonth: YearMonth; cents: Cents }[]
  /** Parcelamentos que terminam nas 6 faturas depois da aberta */
  endings: { dueMonth: YearMonth; count: number; freedCents: Cents }[]
  installmentsLeftCents: Cents
  /** Fatura aberta esperada: o que já foi lançado nela + parcelas estimadas que cairão nela */
  openExpectedCents: Cents
  /** Faturas não pagas (fechadas e aberta, com as parcelas estimadas) + parcelas das próximas faturas */
  committedCents: Cents
  limit: { total: Cents; available: Cents } | null
}

const dueOf = (t: Tx, card: CardCycle): YearMonth => dueMonthOfTx(t, card)

export function cardOverview(txs: Tx[], card: CardCycle & { limitCents: Cents | null }, today: IsoDate): CardOverview {
  const mine = txs.filter((t) => t.cardId === card.id)
  const openDueMonth = monthOf(invoiceDue(invoiceMonthOf(today, card.closingDay), card.closingDay, card.dueDay))

  // Faturas com a comparação contra a média das 3 anteriores que tiveram valor
  const raw = cardInvoices(mine, card, today)
  const invoices = raw.map((inv, i) => {
    const prev = raw.slice(0, i).filter((p) => p.total > 0).slice(-3)
    const avg = prev.length ? Math.round(prev.reduce((s, p) => s + p.total, 0) / prev.length) : null
    return { ...inv, vs: verdictOf(inv.total, avg, prev.length) }
  })

  // Parcelamentos: mesmo lugar, mesmo total de parcelas e mesmo valor
  const groups = new Map<string, Tx[]>()
  for (const t of mine) {
    if (t.kind !== 'expense' || t.installmentNumber === null || t.installmentTotal === null) continue
    const key = `${merchantKey(t.description)}|${String(t.installmentTotal)}|${String(t.amountCents)}`
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const byDue = new Map<YearMonth, Cents>()
  let projectedAtOpen = 0
  const plans: CardPlan[] = []
  for (const [key, list] of groups) {
    const known = new Map<number, Tx>()
    for (const t of list) if (t.installmentNumber !== null) known.set(t.installmentNumber, t)
    const nums = [...known.keys()].sort((a, b) => a - b)
    const lastNum = nums[nums.length - 1]
    const lastTx = lastNum !== undefined ? known.get(lastNum) : undefined
    if (lastNum === undefined || !lastTx) continue
    const total = lastTx.installmentTotal ?? lastNum
    const lastDue = dueOf(lastTx, card)
    let remaining = 0
    let remainingCents = 0
    let projected = false
    for (let k = 1; k <= total; k++) {
      const t = known.get(k)
      if (!t && k < (nums[0] ?? 1)) continue // anteriores à primeira importada: já faturadas
      const due = t ? dueOf(t, card) : shiftMonth(lastDue, k - lastNum)
      const cents = t?.amountCents ?? lastTx.amountCents
      if (!t && due === openDueMonth) projectedAtOpen += cents
      if (due <= openDueMonth) continue
      if (!t) projected = true
      remaining++
      remainingCents += cents
      byDue.set(due, (byDue.get(due) ?? 0) + cents)
    }
    if (remaining === 0) continue
    plans.push({
      key, description: lastTx.description, amountCents: lastTx.amountCents, total, billed: total - remaining, remaining,
      lastDueMonth: shiftMonth(lastDue, total - lastNum), remainingCents, projected,
    })
  }
  plans.sort((a, b) => a.lastDueMonth.localeCompare(b.lastDueMonth) || a.description.localeCompare(b.description))

  const upcoming = Array.from({ length: 12 }, (_, i) => {
    const dueMonth = shiftMonth(openDueMonth, i + 1)
    return { dueMonth, cents: byDue.get(dueMonth) ?? 0 }
  })
  const endMap = new Map<YearMonth, { count: number; freedCents: Cents }>()
  for (const p of plans) {
    if (p.lastDueMonth > shiftMonth(openDueMonth, 6)) continue
    const cur = endMap.get(p.lastDueMonth) ?? { count: 0, freedCents: 0 }
    endMap.set(p.lastDueMonth, { count: cur.count + 1, freedCents: cur.freedCents + p.amountCents })
  }
  const endings = [...endMap].sort((a, b) => a[0].localeCompare(b[0])).map(([dueMonth, v]) => ({ dueMonth, ...v }))

  const installmentsLeftCents = plans.reduce((s, p) => s + p.remainingCents, 0)
  const open = raw.find((i) => monthOf(i.due) === openDueMonth)
  const openExpectedCents = (open?.total ?? 0) + projectedAtOpen
  const unpaid = raw.filter((i) => i.state === 'closed' || i.state === 'open').reduce((s, i) => s + Math.max(0, i.total - i.paid), 0)
  const committedCents = unpaid + projectedAtOpen + installmentsLeftCents
  return {
    openDueMonth, invoices, plans, upcoming, endings, installmentsLeftCents, openExpectedCents, committedCents,
    limit: card.limitCents === null ? null : { total: card.limitCents, available: card.limitCents - committedCents },
  }
}

const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

/** Comprar no dia seguinte ao fechamento dá o maior prazo até pagar. */
export function bestPurchaseDay(card: Pick<CardCycle, 'closingDay' | 'dueDay'>, today: IsoDate): { day: number; daysToPay: number } {
  const day = card.closingDay >= 31 ? 1 : card.closingDay + 1
  const [y, m] = today.split('-').map(Number) as [number, number]
  const lastOfMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  // Exemplo neste mês (ou no próximo, quando o dia não existe neste mês)
  const base = day > lastOfMonth ? shiftMonth(monthOf(today), 1) : monthOf(today)
  const date: IsoDate = `${base}-${String(day).padStart(2, '0')}`
  const due = invoiceDue(invoiceMonthOf(date, card.closingDay), card.closingDay, card.dueDay)
  return { day, daysToPay: daysBetween(date, due) }
}

/** Compra parcelada feita hoje: como ficam as próximas faturas e o limite. Centavos que sobram vão na 1ª parcela. */
export function simulatePurchase(o: CardOverview, card: Pick<CardCycle, 'closingDay' | 'dueDay'>, totalCents: Cents, parcels: number, today: IsoDate) {
  const n = Math.max(1, Math.floor(parcels))
  const base = Math.floor(totalCents / n)
  const first = dueMonthOfTx({ date: today, invoiceDue: null }, { id: '', ...card })
  const expected = (m: YearMonth) => m === o.openDueMonth ? o.openExpectedCents : o.upcoming.find((u) => u.dueMonth === m)?.cents ?? 0
  const rows = Array.from({ length: n }, (_, i) => {
    const dueMonth = shiftMonth(first, i)
    const add = i === 0 ? totalCents - base * (n - 1) : base
    const before = expected(dueMonth)
    return { dueMonth, before, add, after: before + add }
  })
  return { rows, limitAfter: o.limit ? o.limit.available - totalCents : null }
}
