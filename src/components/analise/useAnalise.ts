import { useMemo } from 'react'
import { useAccounts, useCategories, useTransactions, toTx } from '../../data/finance'
import { categoryStats, flowByMonth, monthEndBalances, monthsBack } from '../../domain/analysis'
import { compareMonth, costByCategory, cutoffDate, type Driver, type Entry } from '../../domain/average'
import { groupIdOf, rollupDrivers } from '../../domain/categoryTree'
import type { CostView } from '../../domain/costView'
import { monthOf, type YearMonth } from '../../lib/months'
import { costUpTo, useCostEntries } from '../home/Painel'

/** Parte de cada um: a Casa entra pela metade (mesma conta de `costByCategory`). */
const share = (e: Entry) => (e.paidBy === null ? e.cents : Math.round(e.cents / 2))

/**
 * Tudo o que a tela Análise mostra, no mês escolhido e na visão (Meu/Casa/Tudo).
 * Gastos vêm de `useCostEntries` (a mesma regra do Início); entradas/saídas, das contas corrente e dinheiro.
 */
export function useAnalise(meId: string, view: CostView, month: YearMonth, today: string, window: number) {
  const cost = useCostEntries(meId, view)
  const categories = useCategories()
  const txs = useTransactions(meId)
  const accounts = useAccounts(meId)
  const loading = cost.loading || categories.isPending || txs.isPending || accounts.isPending

  const data = useMemo(() => {
    const { entries, dataMonths } = cost
    const cats = categories.data ?? []
    const isCurrent = month === monthOf(today)
    const day = isCurrent ? Number(today.slice(8, 10)) : 31
    const cut = isCurrent ? today : cutoffDate(month, 31)
    const c = compareMonth({ entries, me: meId, month, today, window, dataMonths })

    // Gasto do mês por categoria (inclui os "fora da média": é o que de fato saiu)
    const inMonth = entries.filter((e) => monthOf(e.date) === month && e.date <= cut)
    const spent: Driver[] = [...costByCategory(inMonth)].map(([categoryId, current]) => ({ categoryId, current, average: 0, diff: current }))
    const drivers = c.status === 'ok' ? c.all : spent
    const groups = rollupDrivers(drivers, cats, null)
    const spentGroups = rollupDrivers(spent, cats, null)

    // Gastos por GRUPO, já na parte de cada um (12 meses, tabela e "onde mais gastou")
    const rows = entries.filter((e) => !e.outsideAverage && e.date <= today)
      .map((e) => ({ date: e.date, cents: share(e), categoryId: groupIdOf(cats, e.categoryId), description: e.description ?? '' }))
    const stats = categoryStats(groups, rows, month, dataMonths, window)

    // Custo por mês: os N meses do "Comparar com" + o escolhido. O mês em andamento vai até hoje.
    const upTo = costUpTo(entries, meId)
    const months12 = monthsBack(month, window + 1)
    const costMonths = months12.map((m) => ({ month: m, cents: dataMonths.has(m) ? upTo(m, m === monthOf(today) ? Number(today.slice(8, 10)) : 31) : null }))
    // Máximo dos meses anteriores com dados, até o MESMO dia (comparação justa com o mês em andamento)
    const before = months12.filter((m) => m < month && dataMonths.has(m))
    const maxSameDay = before.length > 0 ? Math.max(...before.map((m) => upTo(m, day))) : null
    const fullAvgMonths = monthsBack(month, window + 1).slice(0, -1).filter((m) => dataMonths.has(m))
    const fullAverage = fullAvgMonths.length > 0 ? Math.round(fullAvgMonths.reduce((s, m) => s + upTo(m, 31), 0) / fullAvgMonths.length) : null

    // Gasto por grupo de qualquer mês (Comparar meses). Mês atual: até hoje.
    const groupTotals = (m: YearMonth): Map<string | null, number> => {
      const end = m === monthOf(today) ? today : cutoffDate(m, 31)
      const out = new Map<string | null, number>()
      for (const e of entries) {
        if (monthOf(e.date) !== m || e.date > end || e.outsideAverage) continue
        const g = groupIdOf(cats, e.categoryId)
        out.set(g, (out.get(g) ?? 0) + share(e))
      }
      return out
    }

    // Dinheiro das contas corrente e dinheiro (não muda com Meu/Casa/Tudo)
    const all = (txs.data ?? []).map(toTx)
    const active = (accounts.data ?? []).filter((a) => !a.archived)
    const types = new Map(active.map((a) => [a.id, a.type]))
    const cashAccounts = active.filter((a) => a.type === 'checking' || a.type === 'cash')
      .map((a) => ({ id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }))
    const txMonths = new Set(all.map((t) => monthOf(t.date)))
    const firstData = [...txMonths].sort()[0] ?? null
    const flowOf = (months: YearMonth[]) => flowByMonth(all, types, months, txMonths, today)
    const balancesOf = (months: YearMonth[]) => monthEndBalances(cashAccounts, all, months, firstData, today)

    return {
      cats, c, isCurrent, day, drivers, groups, spentGroups, rows, stats, costMonths, maxSameDay, fullAverage, fullAvgMonths: fullAvgMonths.length,
      groupTotals, dataMonths, flowOf, balancesOf, firstData, hasAccounts: cashAccounts.length > 0,
    }
  }, [cost, categories.data, txs.data, accounts.data, meId, month, today, window])

  return { ...data, loading }
}

export type Analise = ReturnType<typeof useAnalise>
