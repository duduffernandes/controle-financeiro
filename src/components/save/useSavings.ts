import { useMemo } from 'react'
import { labelOf } from '../../domain/categoryTree'
import { toTx, useCategories, useHouseholdExpenses, useSuggestionActions, useTransactions } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { futureInstallments } from '../../domain/planning'
import { personShare } from '../../domain/receivables'
import { buildSavings, realized, type Saving, type SpendItem } from '../../domain/savings'
import { todayInSaoPaulo } from '../../lib/dates'
import { monthOf, shiftMonth, type YearMonth } from '../../lib/months'

export type SaveView = 'personal' | 'household'

/** Sugestões da visão escolhida, já separadas pelo que a pessoa decidiu. */
export function useSavings(view: SaveView) {
  const { meId } = useViewer()
  const txs = useTransactions(meId)
  const household = useHouseholdExpenses()
  const categories = useCategories()
  const actions = useSuggestionActions()
  const today = todayInSaoPaulo()

  return useMemo(() => {
    const catName = (id: string | null) => labelOf(categories.data ?? [], id)
    const dataMonths = new Set<YearMonth>()
    let items: SpendItem[] = []
    let incomeByMonth: Map<YearMonth, number> | undefined
    let installmentsNextMonth: number | undefined
    if (view === 'personal') {
      incomeByMonth = new Map()
      for (const t of txs.data ?? []) {
        dataMonths.add(monthOf(t.date))
        if (t.kind === 'income') incomeByMonth.set(monthOf(t.date), (incomeByMonth.get(monthOf(t.date)) ?? 0) + t.amount_cents)
        if (t.scope !== 'personal' || (t.kind !== 'expense' && t.kind !== 'refund')) continue
        // "A receber": só a minha parte entra nas sugestões de economia
        const mine = t.amount_cents - personShare({ kind: t.kind, amountCents: t.amount_cents, personId: t.person_id, personCents: t.person_cents })
        if (mine <= 0) continue
        items.push({
          id: t.id, date: t.date, cents: t.kind === 'refund' ? -mine : mine, description: t.description,
          categoryId: t.category_id, installment: t.installment_total !== null, outsideAverage: t.outside_average,
        })
      }
      const all = (txs.data ?? []).map(toTx).filter((t) => t.scope === 'personal')
      installmentsNextMonth = futureInstallments(all, today).byMonth.get(shiftMonth(monthOf(today), 1)) ?? 0
    } else {
      items = (household.data ?? []).map((h) => {
        dataMonths.add(monthOf(h.date))
        return {
          id: h.transaction_id, date: h.date, cents: h.amount_cents, description: h.description, categoryId: h.category_id,
          installment: h.installment_total !== null, outsideAverage: h.outside_average,
        }
      })
    }
    const all = buildSavings({ items, today, dataMonths, categoryName: catName, ...(incomeByMonth ? { incomeByMonth } : {}), ...(installmentsNextMonth !== undefined ? { installmentsNextMonth } : {}) })
    const decided = (actions.data ?? []).filter((a) => a.view === view)
    const byKey = new Map(decided.map((a) => [a.key, a]))
    const open: Saving[] = []
    for (const s of all) {
      const a = byKey.get(s.key)
      if (!a || (a.status === 'snoozed' && (a.snoozed_until ?? '') <= today)) open.push(s)
    }
    const doing = decided.filter((a) => a.status === 'doing').map((a) => ({
      action: a,
      result: a.target.type === 'none' || a.baseline_cents === null ? null
        : realized(items, a.target, a.baseline_cents, a.started_on, today, dataMonths, catName),
    }))
    const hidden = decided.filter((a) => a.status === 'ignored' || (a.status === 'snoozed' && (a.snoozed_until ?? '') > today))
    const itemsById = new Map(items.map((i) => [i.id, i]))
    return {
      loading: txs.isPending || household.isPending || categories.isPending || actions.isPending,
      top: open.slice(0, 5), more: Math.max(0, open.length - 5), doing, hidden, itemsById, today,
    }
  }, [view, txs.data, txs.isPending, household.data, household.isPending, categories.data, categories.isPending, actions.data, actions.isPending, today])
}
