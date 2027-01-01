import { useMemo } from 'react'
import { toTx, useCategories, useTransactions } from './finance'
import { useHomePrefs } from './homePrefs'
import { toIncomePlan, useIncomePlans } from './incomePlans'
import { usePeople } from './people'
import { useViewer } from './viewer'
import { plansFromSuggestions, stoppedPlans, suggestIncomePlans, type IncomeRow } from '../domain/incomePlans'
import { todayInSaoPaulo } from '../lib/dates'

/**
 * Entradas da pessoa num lugar só (Início, Planejamento → Entradas e sino):
 * as cadastradas, as que se repetem (sugestões), as que o saldo previsto usa e as cadastradas que pararam.
 */
export function useIncomeOutlook(meId: string | null) {
  const txs = useTransactions(meId)
  const plans = useIncomePlans(meId)
  const categories = useCategories()
  const people = usePeople(meId)
  const prefs = useHomePrefs()
  const { me } = useViewer()
  const today = todayInSaoPaulo()
  const data = useMemo(() => {
    const cats = new Map((categories.data ?? []).map((c) => [c.id, c]))
    const incomes: IncomeRow[] = (txs.data ?? []).filter((t) => t.kind === 'income').map((t) => {
      const c = t.category_id ? cats.get(t.category_id) : undefined
      return { ...(({ date, amountCents, description }) => ({ date, amountCents, description }))(toTx(t)),
        needsReview: t.needs_review, categoryKind: c ? (c.kind === 'income' ? 'income' : 'expense') : null, categoryName: c?.name ?? null }
    })
    const rows = plans.data ?? []
    const all = rows.map(toIncomePlan)
    const active = all.filter((p) => !p.archived)
    // Pix com o próprio nome (entre suas contas) e das pessoas do "A receber" (reembolso) não são entrada que se repete
    const excludeNames = [me?.name ?? '', ...(people.data ?? []).map((p) => p.name)].filter(Boolean)
    const suggestions = suggestIncomePlans(incomes, all, prefs.dismissed, { today, excludeNames })
    const usesSuggested = active.length === 0
    const effective = usesSuggested ? plansFromSuggestions(suggestions) : active
    const month = today.slice(0, 7)
    const stoppedIds = new Set(stoppedPlans(all, incomes, today, new Map(rows.map((r) => [r.id, r.created_at]))))
    const stopped = rows.filter((r) => stoppedIds.has(r.id) && !prefs.dismissed.has(stoppedKey(r.id, month)))
    return { incomes, suggestions, effective, usesSuggested, stopped, month }
  }, [txs.data, plans.data, categories.data, people.data, prefs.dismissed, me?.name, today])
  return { ...data, loading: txs.isPending || plans.isPending || categories.isPending }
}

/** Chave do "Continua" de uma entrada que parou (volta a perguntar no mês seguinte). */
export const stoppedKey = (id: string, month: string) => `entrada-parou:${id.slice(0, 8)}|${month}`
