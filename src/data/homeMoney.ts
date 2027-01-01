import { useMemo } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { toBill, useMyBills } from '../components/plan/ContasPagar'
import { useMonthlyByCategory } from '../components/plan/Orcamento'
import { cutoffDate } from '../domain/average'
import { balanceAt, monthSeries, next30Days, projectedBalance } from '../domain/dashboard'
import { accountFlow } from '../domain/ledgerView'
import { flowProjection, monthEndVsAverage } from '../domain/homeView'
import { billsDueThisMonth, budgetStatus, cardInvoices, invoiceDebt, openOccurrences } from '../domain/planning'
import { availableNow, nextDueDate } from '../domain/rules'
import { todayInSaoPaulo } from '../lib/dates'
import { monthOf, shiftMonth } from '../lib/months'
import { usePrefs } from '../lib/PrefsContext'
import { toTx, useAccounts, useBudgets, useCards, useTransactions } from './finance'
import { toIncomePlan, useIncomePlans } from './incomePlans'
import { useIncomeOutlook } from './incomeOutlook'
import { expectedIncomeEvents } from '../domain/incomePlans'
import { personalShortfall } from '../domain/cashflow'

/** Saldo, disponível, saldo previsto e próximos 30 dias: os números do Início (e do sino). */
export function useHomeMoney(ref?: string) {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : ''
  const accounts = useAccounts(meId || null)
  const cards = useCards(meId || null)
  const txs = useTransactions(meId || null)
  const bills = useMyBills()
  const incomePlans = useIncomePlans(meId || null)
  const outlook = useIncomeOutlook(meId || null)
  const today = todayInSaoPaulo()
  const { prefs } = usePrefs()
  const window = prefs.averageWindow
  // Data de referência: hoje, ou o último dia do mês escolhido no Início
  const at = ref ?? today
  const isCurrent = monthOf(at) === monthOf(today)

  const money = useMemo(() => {
    const all = (txs.data ?? []).map(toTx)
    const active = (accounts.data ?? []).filter((a) => !a.archived)
    const bal = (types: string[]) => active.filter((a) => types.includes(a.type)).reduce((s, a) => s + balanceAt(
      { id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }, all, at), 0)
    const bank = bal(['checking', 'cash'])
    const saved = bal(['savings', 'investment'])
    const debts = (cards.data ?? []).filter((c) => !c.archived).map((c) => ({ card: c, debt: invoiceDebt(all, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }, at), due: nextDueDate(at, c.due_day) }))
    // Contas que saem do MEU bolso: minhas pessoais e as da Casa que eu costumo pagar
    const mineToPay = bills.rows.filter((b) => b.scope === 'personal' || b.payer_id === meId).map(toBill)
    const billsDue = isCurrent ? billsDueThisMonth(mineToPay, bills.paidKeys, today) : 0
    // Saldo previsto: receita média dos meses completos com dados (janela escolhida) e faturas que vencem no mês
    const month = monthOf(at)
    const income = new Map<string, number>()
    for (const t of all) if (t.kind === 'income') income.set(monthOf(t.date), (income.get(monthOf(t.date)) ?? 0) + t.amountCents)
    const dataMonths = new Set(all.map((t) => monthOf(t.date)))
    const prev = Array.from({ length: window }, (_, i) => shiftMonth(month, -(i + 1))).filter((m) => dataMonths.has(m))
    const incomeAverage = prev.length ? Math.round(prev.reduce((s, m) => s + (income.get(m) ?? 0), 0) / prev.length) : null
    const invoices = (cards.data ?? []).filter((c) => !c.archived).flatMap((c) =>
      cardInvoices(all, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }, today)
        .filter((i) => i.state === 'open' || i.state === 'closed')
        .map((i) => ({ cardId: c.id, cardName: c.nickname, due: i.due, amount: i.total - i.paid, state: i.state })))
    const invoicesDue = !isCurrent ? 0 : invoices.filter((i) => i.due <= cutoffDate(month, 31) && i.amount > 0).reduce((s, i) => s + i.amount, 0)
    // Com entradas previstas cadastradas, o que falta entrar delas substitui a média
    const plans = (incomePlans.data ?? []).map(toIncomePlan).filter((p) => !p.archived)
    const incomeRows = all.filter((t) => t.kind === 'income').map((t) => ({ date: t.date, amountCents: t.amountCents, description: t.description }))
    // Saldo previsto: as entradas cadastradas; sem nenhuma, só as que se repetem (nunca a média de tudo, que
    // somava resgates, Pix entre as próprias contas e reembolsos)
    const plannedIncomeRest = !isCurrent ? 0
      : expectedIncomeEvents(outlook.effective, incomeRows, today, cutoffDate(month, 31)).reduce((s, e) => s + e.amountCents, 0)
    const projection = projectedBalance({ balance: bank, incomeThisMonth: income.get(month) ?? 0, incomeAverageFullMonth: isCurrent ? incomeAverage : 0, billsDueRest: billsDue, invoicesDueRest: invoicesDue, plannedIncomeRest })
    const in30 = new Date(Date.parse(`${today}T12:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10)
    const byId = new Map(bills.rows.map((b) => [b.id, b]))
    const upcoming = next30Days({
      today,
      bills: openOccurrences(mineToPay, bills.paidKeys, today, in30).map((o) => {
        const b = byId.get(o.billId)
        return { ...o, title: `${b?.description ?? 'Conta'}${b?.scope === 'household' ? ' (Casa)' : ''}`, subtitle: b?.card_id ? 'No cartão' : b?.scope === 'household' ? 'Casa' : 'Pessoal' }
      }),
      invoices,
    })
    // "O saldo pode não cobrir": a mesma regra dos lembretes no celular
    const shortfall = active.some((a) => a.type === 'checking' || a.type === 'cash') ? personalShortfall({
      bank, today, plans, incomes: incomeRows, paidKeys: bills.paidKeys,
      bills: bills.rows.filter((b) => b.scope === 'personal' || b.payer_id === meId).map((b) => ({ ...toBill(b), description: b.description })),
      invoices: invoices.map((i) => ({ cardName: i.cardName, due: i.due, remaining: i.amount })),
    }) : null
    // Fluxo do mês nas contas corrente/dinheiro (inclui pagamento de fatura), com média até o mesmo dia
    const types = new Map(active.map((a) => [a.id, a.type]))
    const cashIds = active.filter((a) => a.type === 'checking' || a.type === 'cash')
      .map((a) => ({ id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }))
    const byMonth = new Map<string, typeof all>()
    for (const t of all) byMonth.set(monthOf(t.date), [...(byMonth.get(monthOf(t.date)) ?? []), t])
    const flowUpTo = (m: string, day: number) => accountFlow((byMonth.get(m) ?? []).filter((t) => t.date <= cutoffDate(m, day)), types)
    const flow = flowUpTo(month, Number(at.slice(8, 10)))
    const incomeVs = monthSeries((m, d) => flowUpTo(m, d).income, at, dataMonths, window, window)
    const spendingVs = monthSeries((m, d) => flowUpTo(m, d).spending, at, dataMonths, window, window)
    const flowProjected = flowProjection({ income: flow.income, spending: flow.spending, expectedIncome: projection.expectedIncome, billsDue, invoicesDue })
    const flowVs = monthEndVsAverage((m) => { const f = flowUpTo(m, 31); return f.income - f.spending }, month, flowProjected, dataMonths, window)
    const monthEnd = (m: string) => cashIds.reduce((s, a) => s + balanceAt(a, all, cutoffDate(m, 31)), 0)
    const projectedVs = monthEndVsAverage(monthEnd, month, projection.projected, dataMonths, window)
    return {
      shortfall, bank, saved, debts, billsDue, invoicesDue, projection, upcoming,
      available: availableNow(bank, debts.map((d) => d.debt), billsDue), hasAccounts: active.length > 0,
      checkingCount: active.filter((a) => a.type === 'checking').length,
      usesPlans: isCurrent && plans.length > 0,
      /** Sem entrada cadastrada: o previsto usa as que se repetem (quantas) */
      repeatingUsed: isCurrent && plans.length === 0 ? outlook.effective.length : 0,
      flow, flowProjected, incomeVs, spendingVs, flowVs, projectedVs, isCurrent, at,
    }
  }, [accounts.data, cards.data, txs.data, today, at, isCurrent, bills.rows, bills.paidKeys, meId, window, incomePlans.data, outlook.effective])

  return { money, loading: accounts.isPending || txs.isPending || cards.isPending || bills.loading || outlook.loading }
}

/** Orçamentos do mês em 80% ou mais (meus e da Casa). */
export function useBudgetAlerts(today: string) {
  return useMonthBudgets(today).filter((a) => a.st.level !== 'ok')
}

/** Todos os orçamentos do mês (meus e da Casa) com o quanto já foi usado. */
export function useMonthBudgets(today: string) {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : null
  const budgets = useBudgets()
  const personal = useMonthlyByCategory('personal')
  const house = useMonthlyByCategory('household')
  const month = monthOf(today)
  return (budgets.data ?? [])
    .filter((b) => b.scope === 'household' || b.owner_id === meId)
    .map((b) => {
      const src = b.scope === 'household' ? house : personal
      return { b, st: budgetStatus(src.byCategory.get(b.category_id)?.get(month) ?? 0, b.limit_cents, month, today) }
    })
}
