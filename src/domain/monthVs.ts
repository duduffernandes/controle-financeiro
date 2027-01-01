/**
 * Texto de "Gastos do mês × média". No mês em andamento, antes do 1º gasto, não compara
 * (daria "−100%" no dia 1º): mostra "Sem gastos ainda". Até o dia 5 (`EARLY_DAYS`) também não:
 * com poucos dias, comparar "até o mesmo dia" exagera (uma compra vira "novo máximo") → "Cedo para comparar".
 */
export type MonthVs = { kind: 'none' } | { kind: 'empty' } | { kind: 'early' } | { kind: 'within' } | { kind: 'diff'; pct: number; diff: number }

export const EARLY_DAYS = 5

/** Mês em andamento e hoje ainda é dia 1 a 5. */
export const isEarlyInMonth = (today: string, isCurrent: boolean): boolean => isCurrent && Number(today.slice(8, 10)) <= EARLY_DAYS

export function monthVsText(c: { current: number; average: number | null }, isCurrent: boolean, today?: string): MonthVs {
  if (isCurrent && c.current === 0) return { kind: 'empty' }
  if (today && isEarlyInMonth(today, isCurrent)) return { kind: 'early' }
  if (c.average === null || c.average <= 0) return { kind: 'none' }
  const pct = Math.round(((c.current - c.average) / c.average) * 100)
  return Math.abs(pct) <= 5 ? { kind: 'within' } : { kind: 'diff', pct, diff: c.current - c.average }
}
