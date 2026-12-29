/**
 * Sugestão para as metas: quanto sobra por mês e como dividir entre as metas. Pura.
 * Sobra = entradas previstas (ou a média das entradas) − meu custo real médio dos últimos 3 meses completos.
 * O custo real já inclui contas fixas, cartão, parcelas e investimentos (que são gasto neste app).
 */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'

export interface Capacity {
  income: Cents
  incomeSource: 'planned' | 'average'
  cost: Cents
  months: YearMonth[]
  free: Cents
}

/** Últimos `window` meses completos (antes do atual) com dados. Sem nenhum, não há conta. */
export function savingCapacity(p: {
  plannedIncome: Cents | null
  incomeByMonth: ReadonlyMap<YearMonth, Cents>
  costByMonth: ReadonlyMap<YearMonth, Cents>
  dataMonths: ReadonlySet<YearMonth>
  today: IsoDate
  window?: number
}): Capacity | null {
  const window = p.window ?? 3
  const months = Array.from({ length: window }, (_, i) => shiftMonth(monthOf(p.today), -(window - i)))
    .filter((m) => p.dataMonths.has(m))
  if (months.length === 0) return null
  const avg = (map: ReadonlyMap<YearMonth, Cents>) => Math.round(months.reduce((s, m) => s + (map.get(m) ?? 0), 0) / months.length)
  const income = p.plannedIncome ?? avg(p.incomeByMonth)
  const cost = avg(p.costByMonth)
  return { income, incomeSource: p.plannedIncome === null ? 'average' : 'planned', cost, months, free: income - cost }
}

export interface GoalNeed { id: string; perMonth: Cents | null; missing: Cents }
export interface GoalSplit {
  rows: { id: string; suggested: Cents; needed: Cents | null }[]
  /** Quanto falta por mês para cumprir todos os prazos */
  shortfall: Cents
  /** Sobra que ficou sem meta */
  leftover: Cents
}

const STEP = 1000
const down = (v: Cents) => Math.max(0, Math.floor(v / STEP) * STEP)

export function splitForGoals(free: Cents, goals: GoalNeed[]): GoalSplit {
  const available = Math.max(0, free)
  const dated = goals.filter((g) => g.perMonth !== null && g.missing > 0)
  const needed = dated.reduce((s, g) => s + (g.perMonth ?? 0), 0)
  const suggested = new Map<string, Cents>(goals.map((g) => [g.id, 0]))
  let left = available
  if (needed <= available) {
    for (const g of dated) suggested.set(g.id, g.perMonth ?? 0)
    left = available - needed
  } else {
    for (const g of dated) {
      const v = down((available * (g.perMonth ?? 0)) / needed)
      suggested.set(g.id, v)
      left -= v
    }
    left = 0
  }
  // Metas sem prazo dividem o que sobrou em partes iguais, sem passar do que falta em cada uma
  let open = goals.filter((g) => g.perMonth === null && g.missing > 0)
  while (left >= STEP && open.length > 0) {
    const share = down(left / open.length)
    if (share === 0) break
    const next: GoalNeed[] = []
    for (const g of open) {
      const room = g.missing - (suggested.get(g.id) ?? 0)
      const give = Math.min(share, room)
      suggested.set(g.id, (suggested.get(g.id) ?? 0) + give)
      left -= give
      if (give === share && room > share) next.push(g)
    }
    if (next.length === open.length) break
    open = next
  }
  return {
    rows: goals.map((g) => ({ id: g.id, suggested: suggested.get(g.id) ?? 0, needed: g.perMonth !== null && g.missing > 0 ? g.perMonth : null })),
    shortfall: Math.max(0, needed - available),
    leftover: left,
  }
}
