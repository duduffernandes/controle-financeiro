import { daysInMonth, type IsoDate } from '../lib/dates'

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number): IsoDate => `${String(y)}-${pad(m)}-${pad(Math.min(d, daysInMonth(y, m)))}`
const parts = (d: IsoDate) => d.split('-').map(Number) as [number, number, number]

/** Data "dd/mm" de uma fatura: no ano do vencimento, ou no anterior se cairia depois dele. */
export function yearForDayMonth(dd: number, mm: number, due: IsoDate): IsoDate {
  const [y] = parts(due)
  const same = iso(y, mm, dd)
  return same <= due ? same : iso(y - 1, mm, dd)
}

/** Mesmo dia do mês anterior (dia 31 vira o último dia do mês). */
export function previousDue(due: IsoDate): IsoDate {
  const [y, m, d] = parts(due)
  return m === 1 ? iso(y - 1, 12, d) : iso(y, m - 1, d)
}

/**
 * Data em que o lançamento conta no app. A fatura mostra a parcela 2 em diante com a data da compra
 * original; ela passa para o mesmo dia no mês anterior ao do vencimento, que é o mês em que é cobrada.
 */
export function billingDate(original: IsoDate, inst: { number: number; total: number } | null, due: IsoDate): IsoDate {
  if (!inst || inst.number < 2) return original
  const [, , d] = parts(original)
  const [py, pm] = parts(previousDue(due))
  return iso(py, pm, d)
}
