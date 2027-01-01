import { useCategories, useCommentCounts, useHouseholdExpenses, useMonthCloses, useSettlements } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { usePrefs } from '../../lib/PrefsContext'
import { casaStats, openPastMonths } from '../../domain/casa'
import { monthSummary, pendingBalance, whoOwes, type SharedExpense } from '../../domain/settlement'
import { todayInSaoPaulo } from '../../lib/dates'
import { formatCents } from '../../lib/money'
import { monthOf, type YearMonth } from '../../lib/months'

/** Tudo o que as 3 abas da Casa usam. Só `household_expenses` (nada pessoal), acertos e fechamentos. */
export function useCasa(month: YearMonth) {
  const { meId, people, nameOf } = useViewer()
  const { prefs } = usePrefs()
  const expenses = useHouseholdExpenses()
  const categories = useCategories()
  const counts = useCommentCounts()
  const closes = useMonthCloses()
  const settlements = useSettlements()
  const today = todayInSaoPaulo()
  const [pa, pb] = people
  const a = pa?.id ?? ''
  const b = pb?.id ?? ''

  const cats = categories.data ?? []
  const groupOf = (id: string | null) => cats.find((c) => c.id === id)?.parent_id ?? id
  const list = expenses.data ?? []
  const shared: SharedExpense[] = list.map((e) => ({ date: e.date, paidBy: e.paid_by, cents: e.amount_cents }))
  const summary = monthSummary(shared, month, a, b)
  const pending = pendingBalance(shared,
    (settlements.data ?? []).map((s) => ({ fromId: s.from_id, toId: s.to_id, cents: s.amount_cents })),
    (closes.data ?? []).map((c) => ({ month: c.month, paid: c.paid })), a, b)
  const stats = casaStats(list.map((e) => ({ date: e.date, cents: e.amount_cents, categoryId: e.category_id })), month, today, groupOf, prefs.averageWindow)
  const openMonths = openPastMonths(list.map((e) => monthOf(e.date)), (closes.data ?? []).map((c) => c.month), monthOf(today))
  const disputed = list.filter((e) => counts.data?.get(e.transaction_id)?.disputed)
  const name = (id: string) => (id === meId ? 'você' : nameOf(id))
  /** "Camila deve R$ 330,00 a você" / "Ninguém deve nada" */
  const owesText = (owed: number) => {
    const w = whoOwes(owed, a, b, meId ?? '')
    if (!w) return 'Ninguém deve nada'
    const debtor = name(w.debtor)
    return `${debtor.charAt(0).toUpperCase()}${debtor.slice(1)} deve ${formatCents(w.cents)} a ${name(w.creditor)}`
  }
  return {
    loading: expenses.isPending || categories.isPending || closes.isPending || settlements.isPending,
    error: expenses.isError, refetch: () => void expenses.refetch(),
    list, inMonth: list.filter((e) => monthOf(e.date) === month), categories: cats, groupOf, counts: counts.data,
    a, b, meId, name, owesText, people, today,
    summary, pending, stats, openMonths, disputed,
    closes: closes.data ?? [], settlements: settlements.data ?? [], shared,
  }
}

export type CasaData = ReturnType<typeof useCasa>
