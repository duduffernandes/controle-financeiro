import { useMemo } from 'react'
import { labelOf } from '../domain/categoryTree'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useHousehold } from '../data/household'
import { whoSeesMyData } from '../lib/accessSummary'
import { Notice } from '../components/ui'
import { Money } from '../components/Money'
import { toTx, useAccounts, useCards, useCategories, useHouseholdExpenses, useTransactions } from '../data/finance'
import { availableNow, currentBalance, nextDueDate, openCardDebt } from '../domain/rules'
import { greetingInSaoPaulo, todayInSaoPaulo } from '../lib/dates'
import { monthLabel, monthOf, shiftMonth } from '../lib/months'
import { cutoffDate } from '../domain/average'
import { usePrefs } from '../lib/PrefsContext'
import { toBill, useMyBills } from '../components/plan/ContasPagar'
import { useMonthlyByCategory } from '../components/plan/Orcamento'
import { billsDueThisMonth, budgetStatus, openOccurrences } from '../domain/planning'
import { useBudgets } from '../data/finance'
import { useSavings } from '../components/save/useSavings'
import { SavingCard } from './Economizar'
import { FaturasCartoes, ResumoMes, SaldoContaCorrente } from '../components/home/Painel'
import { next30Days, projectedBalance } from '../domain/dashboard'
import { cardInvoices } from '../domain/planning'
import { Analise } from '../components/home/Analise'
import { Proximos30 } from '../components/home/Proximos30'
import { SaldoPrevisto } from '../components/home/SaldoPrevisto'
import { Card } from '../components/ui'
import { useHomePrefs } from '../data/homePrefs'
import { Personalizar } from '../components/home/Personalizar'


export function Inicio() {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : ''
  const hasMfa = status.kind === 'ready' && status.hasMfa
  const { data, isPending, isError, refetch } = useHousehold()
  const accounts = useAccounts(meId || null)
  const cards = useCards(meId || null)
  const txs = useTransactions(meId || null)
  const household = useHouseholdExpenses()
  const bills = useMyBills()
  const today = todayInSaoPaulo()
  const { isVisible } = useHomePrefs()
  const { prefs } = usePrefs()
  const window = prefs.averageWindow

  const money = useMemo(() => {
    const all = (txs.data ?? []).map(toTx)
    const active = (accounts.data ?? []).filter((a) => !a.archived)
    const bal = (types: string[]) => active.filter((a) => types.includes(a.type)).reduce((s, a) => s + currentBalance(
      { id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }, all, today), 0)
    const bank = bal(['checking', 'cash'])
    const saved = bal(['savings', 'investment'])
    const debts = (cards.data ?? []).filter((c) => !c.archived).map((c) => ({ card: c, debt: openCardDebt(all, c.id, today), due: nextDueDate(today, c.due_day) }))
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
    const projection = projectedBalance({ balance: bank, incomeThisMonth: income.get(month) ?? 0, incomeAverageFullMonth: incomeAverage, billsDueRest: billsDue, invoicesDueRest: invoicesDue })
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
    return { bank, saved, debts, billsDue, invoicesDue, projection, upcoming, available: availableNow(bank, debts.map((d) => d.debt), billsDue), hasAccounts: active.length > 0 }
  }, [accounts.data, cards.data, txs.data, today, bills.rows, bills.paidKeys, meId, window])

  const upcomingBills = useMemo(() => {
    const in7 = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
    const byId = new Map(bills.rows.map((b) => [b.id, b]))
    return openOccurrences(bills.rows.map(toBill), bills.paidKeys, today, in7 > today ? in7 : today)
      .filter((o) => o.due <= in7)
      .map((o) => ({ ...o, bill: byId.get(o.billId) }))
  }, [bills.rows, bills.paidKeys, today])

  if (isPending) return <p aria-live="polite">Carregando…</p>
  if (isError)
    return (
      <Notice tone="bad">
        Não foi possível carregar seus dados.{' '}
        <button className="underline" onClick={() => void refetch()}>Tentar de novo</button>
      </Notice>
    )
  if (!data)
    return (
      <Notice tone="warn">
        Seu login funciona, mas você ainda não faz parte de uma casa. Peça ao administrador para concluir a
        configuração.
      </Notice>
    )

  const me = data.people.find((p) => p.id === meId)
  const visibility = whoSeesMyData(meId, data.people, data.grants)
  const loadingMoney = accounts.isPending || txs.isPending || cards.isPending

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-muted">{greetingInSaoPaulo()} · {data.household.name}</p>
          <h1 className="text-3xl font-extrabold tracking-tight">Olá, {me?.name ?? 'você'}</h1>
        </div>
        <Personalizar />
      </header>

      {!hasMfa && (
        <Notice tone="warn">
          <strong>Recomendado:</strong> ative a verificação em duas etapas.{' '}
          {me?.role === 'admin' && 'Ela é obrigatória para você ver os dados pessoais dos outros membros. '}
          <Link to="/ajustes" className="underline">Ativar em Ajustes</Link>
        </Notice>
      )}

      {meId && isVisible('saldo') && (loadingMoney ? <p>Carregando…</p> : (
        <SaldoContaCorrente meId={meId} today={today} available={money.available} billsDue={money.billsDue} saved={money.saved} />
      ))}

      {meId && isVisible('previsto') && !loadingMoney && money.hasAccounts && (
        <SaldoPrevisto balance={money.bank} expectedIncome={money.projection.expectedIncome} bills={money.billsDue}
          invoices={money.invoicesDue} projected={money.projection.projected} monthName={monthLabel(monthOf(today))} />
      )}

      {meId && isVisible('faturas') && <FaturasCartoes meId={meId} today={today} />}

      {upcomingBills.some((o) => o.state === 'overdue' || o.state === 'today') && (
        <Notice tone="warn">
          <strong>Atenção:</strong>{' '}
          {upcomingBills.filter((o) => o.state === 'overdue').length > 0 && `${upcomingBills.filter((o) => o.state === 'overdue').length} conta(s) atrasada(s). `}
          {upcomingBills.filter((o) => o.state === 'today').length > 0 && `${upcomingBills.filter((o) => o.state === 'today').length} vence(m) hoje. `}
          <Link to="/planejar?aba=contas" className="underline">Ver contas</Link>
        </Notice>
      )}

      <BudgetAlerts today={today} />

      {meId && isVisible('resumo') && <ResumoMes meId={meId} today={today} />}

      {meId && <Analise meId={meId} today={today} householdLoading={household.isPending} isVisible={isVisible} />}

      {isVisible('dias30') && !loadingMoney && <Proximos30 items={money.upcoming} today={today} />}

      {isVisible('sugestao') && <TopSaving />}

      <Card aria-labelledby="privacidade">
        <h2 id="privacidade" className="mb-2 text-lg font-bold">Quem vê o quê</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {visibility.map((line) => <li key={line}>{line}</li>)}
          <li>Tudo marcado como Casa é visível para os dois, sem banco, cartão ou saldo.</li>
        </ul>
      </Card>
    </div>
  )
}

/** Orçamentos do mês em 80% ou mais (meus e da Casa). */
function BudgetAlerts({ today }: { today: string }) {
  const { meId } = useAuthIds()
  const budgets = useBudgets()
  const personal = useMonthlyByCategory('personal')
  const house = useMonthlyByCategory('household')
  const categories = useCategories()
  const month = monthOf(today)
  const alerts = (budgets.data ?? [])
    .filter((b) => b.scope === 'household' || b.owner_id === meId)
    .map((b) => {
      const src = b.scope === 'household' ? house : personal
      return { b, st: budgetStatus(src.byCategory.get(b.category_id)?.get(month) ?? 0, b.limit_cents, month, today) }
    })
    .filter((a) => a.st.level !== 'ok')
  if (alerts.length === 0) return null
  const name = (id: string) => labelOf(categories.data ?? [], id)
  return (
    <Notice tone={alerts.some((a) => a.st.level === 'over') ? 'bad' : 'warn'}>
      <p className="font-medium">Orçamento do mês</p>
      <ul className="mt-1 list-disc pl-5">
        {alerts.map(({ b, st }) => (
          <li key={b.id}>
            {name(b.category_id)}{b.scope === 'household' ? ' (Casa)' : ''}: {st.level === 'over' ? 'passou do limite' : `${Math.round(st.pct)}% usado`}
            {' '}(<Money cents={st.spent} /> de <Money cents={st.limit} />)
          </li>
        ))}
      </ul>
      <Link to="/planejar" className="underline">Ver orçamento</Link>
    </Notice>
  )
}

function useAuthIds() {
  const { status } = useAuth()
  return { meId: status.kind === 'ready' ? status.session.user.id : null }
}

/** A principal sugestão de economia (visão "Meu"). */
function TopSaving() {
  const s = useSavings('personal')
  const top = s.top[0]
  if (s.loading) return null
  return (
    <section aria-labelledby="principal-sugestao" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="principal-sugestao" className="text-lg font-semibold">Principal sugestão</h2>
        <Link to="/economizar" className="text-sm underline">Ver todas</Link>
      </div>
      {top ? <SavingCard sug={top} view="personal" itemsById={s.itemsById} compact />
        : <p className="text-sm text-muted">Nenhuma sugestão de economia agora. Elas aparecem com pelo menos 3 meses de lançamentos.</p>}
    </section>
  )
}
