/**
 * Linha do tempo do saldo da conta corrente: saldo de hoje, entradas previstas, contas e faturas, dia a dia.
 * Serve para avisar antes que o saldo não cubra uma conta ou fatura. Funções puras.
 */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'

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
