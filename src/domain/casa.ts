/** Contas da tela Casa (resumo, meses abertos, comentários). Puras, sem nada pessoal: só `household_expenses`. */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { cutoffDate } from './average'

export interface CasaItem { date: IsoDate; cents: Cents; categoryId: string | null }

export interface CasaStats {
  total: Cents
  count: number
  /** Média dos até 6 meses anteriores COM DADOS (no mês em andamento, até o mesmo dia); null se não houver */
  average: Cents | null
  max: Cents | null
  /** % contra a média (arredondado); null sem média */
  pct: number | null
  /** Por grupo de categoria, do maior para o menor */
  byCategory: { categoryId: string | null; cents: Cents; average: Cents | null }[]
  /** Os N + 1 meses que terminam no mês escolhido (total do mês inteiro); o nome ficou do tempo dos 6 fixos */
  last6: { month: YearMonth; cents: Cents }[]
}

/** `window` = "Comparar com: N meses": média/máximo dos N meses anteriores com dados; gráfico com N + 1 meses. */
export function casaStats(items: CasaItem[], month: YearMonth, today: IsoDate, groupOf: (id: string | null) => string | null, window = 3): CasaStats {
  const current = monthOf(today) === month
  const day = Number(today.slice(8, 10))
  const withData = new Set(items.map((i) => monthOf(i.date)))
  const previous = Array.from({ length: window }, (_, k) => shiftMonth(month, k - window)).filter((m) => withData.has(m))
  // No mês em andamento, os meses anteriores contam só até o mesmo dia
  const counts = (i: CasaItem, m: YearMonth) => monthOf(i.date) === m && (!current || m === month || i.date <= cutoffDate(m, day))

  const totalOf = (m: YearMonth) => items.filter((i) => counts(i, m)).reduce((s, i) => s + i.cents, 0)
  const inMonth = items.filter((i) => monthOf(i.date) === month)
  const total = inMonth.reduce((s, i) => s + i.cents, 0)
  const prevTotals = previous.map(totalOf)
  const average = prevTotals.length ? Math.round(prevTotals.reduce((s, v) => s + v, 0) / prevTotals.length) : null
  const max = prevTotals.length ? Math.max(...prevTotals) : null
  const pct = average !== null && average > 0 ? Math.round(((total - average) / average) * 100) : null

  const byGroup = new Map<string | null, Cents>()
  for (const i of inMonth) byGroup.set(groupOf(i.categoryId), (byGroup.get(groupOf(i.categoryId)) ?? 0) + i.cents)
  const groupAverage = (g: string | null): Cents | null => {
    const vals = previous.map((m) => items.filter((i) => counts(i, m) && groupOf(i.categoryId) === g).reduce((s, i) => s + i.cents, 0))
    const sum = vals.reduce((s, v) => s + v, 0)
    return vals.length && sum !== 0 ? Math.round(sum / vals.length) : null
  }
  const byCategory = [...byGroup.entries()].sort((a, b) => b[1] - a[1]).map(([categoryId, cents]) => ({ categoryId, cents, average: groupAverage(categoryId) }))

  const last6 = Array.from({ length: window + 1 }, (_, k) => shiftMonth(month, k - window))
    .map((m) => ({ month: m, cents: items.filter((i) => monthOf(i.date) === m).reduce((s, i) => s + i.cents, 0) }))

  return { total, count: inMonth.length, average, max, pct, byCategory, last6 }
}

/** Meses anteriores ao atual com gasto da casa e ainda sem fechamento, do mais recente para o mais antigo. */
export function openPastMonths(monthsWithData: YearMonth[], closed: YearMonth[], current: YearMonth): YearMonth[] {
  const done = new Set(closed)
  return [...new Set(monthsWithData)].filter((m) => m < current && !done.has(m)).sort().reverse()
}

export interface CommentRow { transaction_id: string; kind: string; author_id: string; created_at: string }
export interface CommentInfo { total: number; disputed: boolean; disputedBy: string | null }

/** Por gasto: quantos comentários e se a última contestação ainda está aberta (pela ordem do tempo). */
export function commentSummary(rows: CommentRow[]): Map<string, CommentInfo> {
  const out = new Map<string, CommentInfo>()
  for (const r of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const c = out.get(r.transaction_id) ?? { total: 0, disputed: false, disputedBy: null }
    c.total += 1
    if (r.kind === 'dispute') { c.disputed = true; c.disputedBy = r.author_id }
    if (r.kind === 'resolved') { c.disputed = false; c.disputedBy = null }
    out.set(r.transaction_id, c)
  }
  return out
}
