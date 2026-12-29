import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { cutoffDate } from './average'
import { verdictOf, type VsAverage } from './dashboard'

/** Mês escolhido no Início (`?mes=`): até o mês atual. Mês passado usa o último dia dele como referência. */
export function homeMonth(param: string | null, today: IsoDate): { month: YearMonth; ref: IsoDate; isCurrent: boolean } {
  const current = monthOf(today)
  const ok = param !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(param) && param < current
  if (!ok) return { month: current, ref: today, isCurrent: true }
  return { month: param, ref: cutoffDate(param, 31), isCurrent: false }
}

/** Meses usados nas médias do Início: inteiro de 1 a 12; qualquer outra coisa vira 3. */
export function clampWindow(n: unknown): number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 12 ? n : 3
}

/** Um valor de fim de mês (saldo) contra a média dos fins dos meses anteriores com dados. */
export function monthEndVsAverage(valueOf: (m: YearMonth) => Cents, month: YearMonth, current: Cents, dataMonths: Set<YearMonth>, window: number): VsAverage {
  const used: YearMonth[] = []
  for (let k = 1; k <= window; k++) {
    const m = shiftMonth(month, -k)
    if (dataMonths.has(m)) used.push(m)
  }
  const avg = used.length ? Math.round(used.reduce((s, m) => s + valueOf(m), 0) / used.length) : null
  return verdictOf(current, avg, used.length)
}

/** Resultado do mês nas contas até o fim do mês: o que entrou e falta entrar − o que saiu e falta sair. */
export function flowProjection(p: { income: Cents; spending: Cents; expectedIncome: Cents; billsDue: Cents; invoicesDue: Cents }): Cents {
  return p.income + p.expectedIncome - p.spending - p.billsDue - p.invoicesDue
}
