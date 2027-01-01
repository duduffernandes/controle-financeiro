/**
 * Texto de "Gastos do mês × média". No mês em andamento, antes do 1º gasto, não compara
 * (daria "−100%" no dia 1º): mostra "Sem gastos ainda este mês".
 */
export type MonthVs = { kind: 'none' } | { kind: 'empty' } | { kind: 'within' } | { kind: 'diff'; pct: number; diff: number }

export function monthVsText(c: { current: number; average: number | null }, isCurrent: boolean): MonthVs {
  if (isCurrent && c.current === 0) return { kind: 'empty' }
  if (c.average === null || c.average <= 0) return { kind: 'none' }
  const pct = Math.round(((c.current - c.average) / c.average) * 100)
  return Math.abs(pct) <= 5 ? { kind: 'within' } : { kind: 'diff', pct, diff: c.current - c.average }
}
