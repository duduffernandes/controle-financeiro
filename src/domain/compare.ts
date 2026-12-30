/** Comparar meses (tela Análise): gasto por categoria do mês A contra o mês B. Puras. */
import type { Cents } from '../lib/money'

export interface CompareRow { id: string | null; a: Cents; b: Cents; diff: Cents }
export interface Comparison {
  rows: CompareRow[]
  totalA: Cents
  totalB: Cents
  diff: Cents
  /** Quantas categorias subiram / desceram */
  up: number
  down: number
  biggestUp: CompareRow | null
  biggestDown: CompareRow | null
}

/** Linhas da maior alta para a maior queda (diferença = B − A); categorias zeradas nos dois somem. */
export function compareMonths(a: ReadonlyMap<string | null, Cents>, b: ReadonlyMap<string | null, Cents>): Comparison {
  const rows = [...new Set([...a.keys(), ...b.keys()])]
    .map((id) => { const va = a.get(id) ?? 0; const vb = b.get(id) ?? 0; return { id, a: va, b: vb, diff: vb - va } })
    .filter((r) => r.a !== 0 || r.b !== 0)
    .sort((x, y) => y.diff - x.diff || y.b - x.b)
  const totalA = rows.reduce((s, r) => s + r.a, 0)
  const totalB = rows.reduce((s, r) => s + r.b, 0)
  const ups = rows.filter((r) => r.diff > 0)
  const downs = rows.filter((r) => r.diff < 0)
  return {
    rows, totalA, totalB, diff: totalB - totalA, up: ups.length, down: downs.length,
    biggestUp: ups[0] ?? null, biggestDown: downs.length > 0 ? downs.reduce((m, r) => (r.diff < m.diff ? r : m)) : null,
  }
}

/** Média por categoria de vários meses (a categoria que falta num mês conta zero), arredondada. */
export function averageOf(months: readonly ReadonlyMap<string | null, Cents>[]): Map<string | null, Cents> {
  const out = new Map<string | null, Cents>()
  if (months.length === 0) return out
  for (const m of months) for (const [k, v] of m) out.set(k, (out.get(k) ?? 0) + v)
  for (const [k, v] of out) out.set(k, Math.round(v / months.length))
  return out
}
