/**
 * Linha do tempo do saldo da conta corrente: saldo de hoje, entradas previstas, contas e faturas, dia a dia.
 * Serve para avisar antes que o saldo não cubra uma conta ou fatura. Funções puras.
 */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { expectedIncomeEvents, type IncomePlan, type IncomeRow } from './incomePlans'
import { openOccurrences, type Bill } from './planning'

/** Entrada positiva, saída negativa. */
export interface FlowEvent { date: IsoDate; amountCents: Cents; title: string }
export interface FlowPoint { date: IsoDate; balance: Cents; title: string }
export interface Shortfall { date: IsoDate; title: string; missing: Cents }

const addDays = (date: IsoDate, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/**
 * O saldo depois de cada evento, em ordem, de hoje até `days` dias. O que já venceu e não foi pago conta hoje.
 * No mesmo dia, as entradas vêm antes das saídas (o salário cai de manhã; a fatura é debitada depois).
 */
export function cashflow(start: Cents, today: IsoDate, events: FlowEvent[], days = 35): FlowPoint[] {
  const until = addDays(today, days)
  const list = events
    .map((e) => ({ ...e, date: e.date < today ? today : e.date }))
    .filter((e) => e.date <= until && e.amountCents !== 0)
    .sort((a, b) => a.date.localeCompare(b.date) || b.amountCents - a.amountCents)
  const points: FlowPoint[] = [{ date: today, balance: start, title: 'Saldo de hoje' }]
  let balance = start
  for (const e of list) {
    balance += e.amountCents
    points.push({ date: e.date, balance, title: e.title })
  }
  return points
}

/** O primeiro momento, até `within` dias, em que o saldo fica negativo, e quanto falta. */
export function firstShortfall(points: FlowPoint[], today: IsoDate, within = 10): Shortfall | null {
  const limit = addDays(today, within)
  const p = points.find((x) => x.date <= limit && x.balance < 0)
  return p ? { date: p.date, title: p.title, missing: -p.balance } : null
}

/**
 * O alerta de uma pessoa: saldo (corrente + dinheiro) + entradas previstas − contas que saem da conta − faturas, 35 dias.
 * Só com entradas previstas cadastradas (sem elas, qualquer conta "faltaria" antes do salário). Contas no cartão já
 * estão na fatura; contas e faturas atrasadas ficam fora (já aparecem como atrasadas e muitas vezes já saíram da conta).
 */
export function personalShortfall(p: {
  bank: Cents; today: IsoDate; plans: IncomePlan[]; incomes: IncomeRow[]
  bills: (Bill & { description: string })[]; paidKeys: Set<string>
  invoices: { cardName: string; due: IsoDate; remaining: Cents }[]
}): Shortfall | null {
  const plans = p.plans.filter((x) => !x.archived)
  if (plans.length === 0) return null
  const until = addDays(p.today, 35)
  const byId = new Map(p.bills.map((b) => [b.id, b]))
  return firstShortfall(cashflow(p.bank, p.today, [
    ...expectedIncomeEvents(plans, p.incomes, p.today, until),
    ...openOccurrences(p.bills.filter((b) => !b.onCard), p.paidKeys, p.today, until).filter((o) => o.due >= p.today)
      .map((o) => ({ date: o.due, amountCents: -o.amountCents, title: byId.get(o.billId)?.description ?? 'Conta' })),
    ...p.invoices.filter((i) => i.remaining > 0 && i.due >= p.today).map((i) => ({ date: i.due, amountCents: -i.remaining, title: `Fatura ${i.cardName}` })),
  ]), p.today)
}
