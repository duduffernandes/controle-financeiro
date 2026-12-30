import type { IsoDate } from '../lib/dates'
import { daysInMonth } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { myHouseholdShare } from './settlement'

/**
 * Um gasto para a comparação com a média. `cents` positivo = gasto; negativo = estorno.
 * `paidBy` preenchido = gasto da casa, que entra pela regra do acerto (minha parte);
 * `paidBy` nulo = entra inteiro (gasto pessoal, ou visão "Casa").
 */
export interface Entry {
  date: IsoDate
  cents: Cents
  categoryId: string | null
  outsideAverage: boolean
  paidBy: string | null
  /** Descrição (só para "onde mais gastou") */
  description?: string
}

/** Meses na média: 1 a 12 (`clampWindow`) */
export type AverageWindow = number

/** Regra 6 (meu custo real): pessoais + minha parte da casa. */
export function costOf(entries: Entry[], me: string): Cents {
  let own = 0
  let paidMe = 0
  let paidOther = 0
  for (const e of entries) {
    if (e.paidBy === null) own += e.cents
    else if (e.paidBy === me) paidMe += e.cents
    else paidOther += e.cents
  }
  return own + (paidMe === 0 && paidOther === 0 ? 0 : myHouseholdShare(paidMe, paidOther))
}

/** Custo por categoria (a casa entra pela metade, arredondada; só para explicar diferenças). */
export function costByCategory(entries: Entry[]): Map<string | null, Cents> {
  const out = new Map<string | null, Cents>()
  for (const e of entries) {
    const v = e.paidBy === null ? e.cents : Math.round(e.cents / 2)
    out.set(e.categoryId, (out.get(e.categoryId) ?? 0) + v)
  }
  return out
}

/** Último dia usado na comparação justa: o mesmo dia de hoje, ou o último dia do mês se ele não existir. */
export function cutoffDate(month: YearMonth, day: number): IsoDate {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const d = Math.min(day, daysInMonth(y, m))
  return `${month}-${d.toString().padStart(2, '0')}`
}

export interface Driver { categoryId: string | null; current: Cents; average: Cents; diff: Cents }

export type Comparison =
  | { status: 'future' }
  | { status: 'no-history'; current: Cents; missing: YearMonth[] }
  | {
      status: 'ok'
      /** 'partial' = mês em andamento, comparado até o mesmo dia */
      mode: 'partial' | 'full'
      day: number | null
      current: Cents
      /** Total do mês, inclusive o que foi marcado como fora da média */
      currentWithOutside: Cents
      average: Cents
      diff: Cents
      /** null quando a média é zero */
      pct: number | null
      verdict: 'above' | 'below' | 'within'
      monthsUsed: YearMonth[]
      /** Meses sem nenhum dado no período: ficaram fora da média */
      missing: YearMonth[]
      /** Estimativa de fechamento (só no mês em andamento) */
      projection: Cents | null
      up: Driver[]
      down: Driver[]
      /** Todas as categorias do mês e da média, da maior para a menor no mês */
      all: Driver[]
    }

export function compareMonth(p: {
  entries: Entry[]
  me: string
  month: YearMonth
  today: IsoDate
  window: AverageWindow
  /** Meses com algum dado lançado ou importado */
  dataMonths: Set<YearMonth>
}): Comparison {
  const thisMonth = monthOf(p.today)
  if (p.month > thisMonth) return { status: 'future' }
  const partial = p.month === thisMonth
  const day = partial ? Number(p.today.slice(8, 10)) : 31

  const byMonth = new Map<YearMonth, Entry[]>()
  for (const e of p.entries) {
    const m = monthOf(e.date)
    byMonth.set(m, [...(byMonth.get(m) ?? []), e])
  }
  const upTo = (m: YearMonth, onlyAverage: boolean, limitDay: number) => {
    const cut = cutoffDate(m, limitDay)
    return (byMonth.get(m) ?? []).filter((e) => e.date <= cut && (!onlyAverage || !e.outsideAverage))
  }

  const first = [...p.dataMonths].sort()[0]
  const used: YearMonth[] = []
  const missing: YearMonth[] = []
  for (let k = 1; k <= p.window; k++) {
    const m = shiftMonth(p.month, -k)
    if (p.dataMonths.has(m)) used.push(m)
    else if (first !== undefined && m >= first) missing.push(m)
  }

  const curEntries = upTo(p.month, true, day)
  const current = costOf(curEntries, p.me)
  if (used.length === 0) return { status: 'no-history', current, missing }

  const n = used.length
  const avgOf = (limitDay: number) => Math.round(used.reduce((s, m) => s + costOf(upTo(m, true, limitDay), p.me), 0) / n)
  const average = avgOf(day)
  const diff = current - average
  const pct = average > 0 ? (diff / average) * 100 : null
  const verdict: 'above' | 'below' | 'within' =
    pct === null ? (diff > 0 ? 'above' : diff < 0 ? 'below' : 'within')
      : Math.abs(pct) <= 5 ? 'within' : pct > 0 ? 'above' : 'below'

  let projection: Cents | null = null
  if (partial) {
    const typicalRest = Math.max(0, avgOf(31) - average)
    const knownLater = costOf((byMonth.get(p.month) ?? []).filter((e) => e.date > p.today && !e.outsideAverage), p.me)
    projection = current + Math.max(typicalRest, knownLater)
  }

  const curCat = costByCategory(curEntries)
  const avgCat = new Map<string | null, Cents>()
  for (const m of used) {
    for (const [c, v] of costByCategory(upTo(m, true, day))) avgCat.set(c, (avgCat.get(c) ?? 0) + v)
  }
  const drivers: Driver[] = [...new Set([...curCat.keys(), ...avgCat.keys()])].map((c) => {
    const cur = curCat.get(c) ?? 0
    const avg = Math.round((avgCat.get(c) ?? 0) / n)
    return { categoryId: c, current: cur, average: avg, diff: cur - avg }
  })
  const up = drivers.filter((d) => d.diff > 0).sort((a, b) => b.diff - a.diff).slice(0, 3)
  const down = drivers.filter((d) => d.diff < 0).sort((a, b) => a.diff - b.diff).slice(0, 3)

  return {
    status: 'ok', mode: partial ? 'partial' : 'full', day: partial ? day : null,
    current, currentWithOutside: costOf(upTo(p.month, false, day), p.me),
    average, diff, pct, verdict, monthsUsed: used, missing, projection, up, down,
    all: [...drivers].sort((a, b) => b.current - a.current || b.average - a.average),
  }
}
