/**
 * Contas da tela Análise (Visão geral, Por categoria e Evolução). Puras, sem rede.
 * Mês sem nenhum dado lançado ou importado fica EM BRANCO (null): mês sem importação não é mês sem gasto.
 */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import type { Driver } from './average'
import { cutoffDate } from './average'
import { balanceAt, categoryMonths } from './dashboard'
import { accountFlow } from './ledgerView'
import { merchantKey } from './suggest'
import type { Account, Tx } from './types'

/** Os `n` meses que terminam em `end`, do mais antigo para o mais novo. */
export function monthsBack(end: YearMonth, n: number): YearMonth[] {
  return Array.from({ length: n }, (_, i) => shiftMonth(end, i - n + 1))
}

/** Último dia que conta no mês: hoje no mês atual, senão o último dia do mês. */
const lastDay = (m: YearMonth, today: IsoDate): IsoDate => (m === monthOf(today) ? today : cutoffDate(m, 31))

export interface FlowMonth { month: YearMonth; income: Cents | null; spending: Cents | null; saved: Cents | null; savedPct: number | null }

/** Entradas, saídas (dinheiro que entrou e saiu das contas corrente/dinheiro), sobra e % guardado do que entrou. */
export function flowByMonth(txs: Tx[], accountTypes: ReadonlyMap<string, string>, months: YearMonth[], dataMonths: ReadonlySet<YearMonth>, today: IsoDate): FlowMonth[] {
  return months.map((month) => {
    if (!dataMonths.has(month)) return { month, income: null, spending: null, saved: null, savedPct: null }
    const end = lastDay(month, today)
    const f = accountFlow(txs.filter((t) => monthOf(t.date) === month && t.date <= end), accountTypes)
    const saved = f.income - f.spending
    return { month, income: f.income, spending: f.spending, saved, savedPct: f.income > 0 ? Math.round((saved / f.income) * 1000) / 10 : null }
  })
}

/** Saldo somado das contas no fim de cada mês (no mês atual, hoje). Em branco antes do primeiro mês com dados. */
export function monthEndBalances(accounts: Account[], txs: Tx[], months: YearMonth[], firstData: YearMonth | null, today: IsoDate): { month: YearMonth; cents: Cents | null }[] {
  return months.map((month) => ({
    month,
    cents: firstData === null || month < firstData || month > monthOf(today) ? null
      : accounts.reduce((s, a) => s + balanceAt(a, txs, lastDay(month, today)), 0),
  }))
}

export interface CategoryStat {
  id: string | null
  current: Cents
  /** Média dos meses anteriores com dados (até o mesmo dia no mês em andamento); null sem histórico */
  average: Cents | null
  /** Maior mês inteiro dos 12 anteriores com dados */
  max: Cents | null
  /** % contra a média, arredondado; null sem média */
  pct: number | null
  months: { month: YearMonth; cents: Cents }[]
}

/**
 * Tabela "Por categoria": parte das comparações do mês (`drivers`, já por grupo) e acrescenta máximo e 12 meses.
 * `rows` = gastos já por grupo (a Casa na parte de cada um). Ordem: maior gasto do mês primeiro.
 */
/** `window` = "Comparar com: N meses": gráfico com N + 1 meses e máximo dos N anteriores com dados. */
export function categoryStats(drivers: readonly Driver[], rows: readonly { date: IsoDate; cents: Cents; categoryId: string | null }[], month: YearMonth, dataMonths: ReadonlySet<YearMonth>, window = 3): CategoryStat[] {
  return drivers.filter((d) => d.current > 0 || d.average > 0).map((d) => {
    const months = categoryMonths(rows.map((r) => ({ ...r, categoryId: r.categoryId ?? '∅' })), new Set([d.categoryId ?? '∅']), month, window + 1)
    const before = months.filter((m) => m.month < month && dataMonths.has(m.month))
    const max = before.length > 0 && d.average > 0 ? Math.max(...before.map((m) => m.cents)) : null
    const average = d.average > 0 ? d.average : null
    return { id: d.categoryId, current: d.current, average, max, pct: average ? Math.round((d.diff / average) * 100) : null, months }
  }).sort((a, b) => b.current - a.current)
}

/** Onde mais gastou na categoria (chaves = grupo e subcategorias), no mês e até a data. Junta pela origem. */
export function topMerchants(rows: readonly { date: IsoDate; cents: Cents; categoryId: string | null; description: string }[], keys: ReadonlySet<string>, month: YearMonth, upTo: IsoDate, n: number): { name: string; cents: Cents; count: number }[] {
  const out = new Map<string, { name: string; cents: Cents; count: number }>()
  for (const r of rows) {
    if (r.categoryId === null || !keys.has(r.categoryId) || monthOf(r.date) !== month || r.date > upTo) continue
    const k = merchantKey(r.description) || r.description
    const cur = out.get(k)
    if (cur) { cur.cents += r.cents; cur.count++ } else out.set(k, { name: r.description, cents: r.cents, count: 1 })
  }
  return [...out.values()].filter((x) => x.cents > 0).sort((a, b) => b.cents - a.cents).slice(0, n)
}
