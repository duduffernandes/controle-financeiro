import { useMemo } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { toBill, useMyBills } from '../components/plan/ContasPagar'
import { useMonthlyByCategory } from '../components/plan/Orcamento'
import { cutoffDate } from '../domain/average'
import { next30Days, projectedBalance } from '../domain/dashboard'
import { billsDueThisMonth, budgetStatus, cardInvoices, invoiceDebt, openOccurrences } from '../domain/planning'
import { availableNow, currentBalance, nextDueDate } from '../domain/rules'
import { todayInSaoPaulo } from '../lib/dates'
import { monthOf, shiftMonth } from '../lib/months'
import { usePrefs } from '../lib/PrefsContext'
import { toTx, useAccounts, useBudgets, useCards, useTransactions } from './finance'
import { toIncomePlan, useIncomePlans } from './incomePlans'
import { expectedIncomeEvents } from '../domain/incomePlans'
import { cashflow, firstShortfall } from '../domain/cashflow'

/** Saldo, disponível, saldo previsto e próximos 30 dias: os números do Início (e do sino). */
export function useHomeMoney() {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : ''
  const accounts = useAccounts(meId || null)
  const cards = useCards(meId || null)
  const txs = useTransactions(meId || null)
  const bills = useMyBills()
  const incomePlans = useIncomePlans(meId || null)
  const today = todayInSaoPaulo()
  const { prefs } = usePrefs()
  const window = prefs.averageWindow

  const money = useMemo(() => {
    const all = (txs.data ?? []).map(toTx)
    const active = (accounts.data ?? []).filter((a) => !a.archived)
    const bal = (types: string[]) => active.filter((a) => types.includes(a.type)).reduce((s, a) => s + currentBalance(
      { id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }, all, today), 0)
    const bank = bal(['checking', 'cash'])
    const saved = bal(['savings', 'investment'])
    const debts = (cards.data ?? []).filter((c) => !c.archived).map((c) => ({ card: c, debt: invoiceDebt(all, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }, today), due: nextDueDate(today, c.due_day) }))
    // Contas que saem do MEU bolso: minhas pessoais e as da Casa que eu costumo pagar
    const mineToPay = bills.rows.filter((b) => b.scope === 'personal' || b.payer_id === meId).map(toBill)
    const billsDue = billsDueThisMonth(mineToPay, bills.paidKeys, today)
    // Saldo previsto: receita média dos meses completos com dados (janela escolhida) e faturas que vencem no mês
    const month = monthOf(today)
    const income = new Map<string, number>()
    for (const t of all) if (t.kind === 'income') income.set(monthOf(t.date), (income.get(monthOf(t.date)) ?? 0) + t.amountCents)
    const dataMonths = new Set(all.map((t) => monthOf(t.date)))
    const prev = Array.from({ length: window }, (_, i) => shiftMonth(month, -(i + 1))).filter((m) => dataMonths.has(m))
    const incomeAverage = prev.length ? Math.round(prev.reduce((s, m) => s + (income.get(m) ?? 0), 0) / prev.length) : null
    const invoices = (cards.data ?? []).filter((c) => !c.archived).flatMap((c) =>
      cardInvoices(all, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }, today)
        .filter((i) => i.state === 'open' || i.state === 'closed')
        .map((i) => ({ cardId: c.id, cardName: c.nickname, due: i.due, amount: i.total - i.paid, state: i.state })))
    const invoicesDue = invoices.filter((i) => i.due <= cutoffDate(month, 31) && i.amount > 0).reduce((s, i) => s + i.amount, 0)
    // Com entradas previstas cadastradas, o que falta entrar delas substitui a média
    const plans = (incomePlans.data ?? []).map(toIncomePlan).filter((p) => !p.archived)
    const incomeRows = all.filter((t) => t.kind === 'income').map((t) => ({ date: t.date, amountCents: t.amountCents, description: t.description }))
    const plannedIncomeRest = plans.length > 0
      ? expectedIncomeEvents(plans, incomeRows, today, cutoffDate(month, 31)).reduce((s, e) => s + e.amountCents, 0) : null
    const projection = projectedBalance({ balance: bank, incomeThisMonth: income.get(month) ?? 0, incomeAverageFullMonth: incomeAverage, billsDueRest: billsDue, invoicesDueRest: invoicesDue, plannedIncomeRest })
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
    // Linha do tempo (35 dias): só com entradas previstas cadastradas; sem elas, qualquer conta "faltaria" antes do salário
    const in35 = new Date(Date.parse(`${today}T12:00:00Z`) + 35 * 86_400_000).toISOString().slice(0, 10)
    const shortfall = plans.length > 0 && active.some((a) => a.type === 'checking' || a.type === 'cash') ? firstShortfall(cashflow(bank, today, [
      ...expectedIncomeEvents(plans, incomeRows, today, in35),
      // Contas pagas no cartão já estão na fatura
      // Atrasadas ficam fora: já aparecem no sino e muitas vezes já saíram da conta sem ser marcadas
      ...openOccurrences(mineToPay.filter((b) => !b.onCard), bills.paidKeys, today, in35).filter((o) => o.due >= today)
        .map((o) => ({ date: o.due, amountCents: -o.amountCents, title: byId.get(o.billId)?.description ?? 'Conta' })),
      ...invoices.filter((i) => i.amount > 0 && i.due >= today).map((i) => ({ date: i.due, amountCents: -i.amount, title: `Fatura ${i.cardName}` })),
    ]), today) : null
    return { shortfall, bank, saved, debts, billsDue, invoicesDue, projection, upcoming, available: availableNow(bank, debts.map((d) => d.debt), billsDue), hasAccounts: active.length > 0, usesPlans: plannedIncomeRest !== null }
  }, [accounts.data, cards.data, txs.data, today, bills.rows, bills.paidKeys, meId, window, incomePlans.data])

  return { money, loading: accounts.isPending || txs.isPending || cards.isPending || bills.loading }
}

/** Orçamentos do mês em 80% ou mais (meus e da Casa). */
export function useBudgetAlerts(today: string) {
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
    .filter((a) => a.st.level !== 'ok')
}
