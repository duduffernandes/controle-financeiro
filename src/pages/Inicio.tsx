import { Fragment, useMemo } from 'react'
import { useBudgetAlerts, useHomeMoney } from '../data/homeMoney'
import { labelOf } from '../domain/categoryTree'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useHousehold } from '../data/household'
import { whoSeesMyData } from '../lib/accessSummary'
import { Notice } from '../components/ui'
import { Money } from '../components/Money'
import { useCategories, useHouseholdExpenses } from '../data/finance'
import { formatDateBR, greetingInSaoPaulo, todayInSaoPaulo } from '../lib/dates'
import { monthLabel, monthOf } from '../lib/months'
import { toBill, useMyBills } from '../components/plan/ContasPagar'
import { openOccurrences } from '../domain/planning'
import { useSavings } from '../components/save/useSavings'
import { SavingCard } from './Economizar'
import { FaturasCartoes, FluxoMes, SaldoContas } from '../components/home/Painel'
import { MediaTopo } from '../components/home/Topo'
import { MonthPicker } from '../components/MonthPicker'
import { homeMonth } from '../domain/homeView'
import { cutoffDate } from '../domain/average'
import { Analise } from '../components/home/Analise'
import { Proximos30 } from '../components/home/Proximos30'
import { SaldoPrevisto } from '../components/home/SaldoPrevisto'
import { Card, Esqueleto } from '../components/ui'
import { Carrossel, type Slide } from '../components/Carrossel'
import { useHomePrefs } from '../data/homePrefs'
import { Personalizar } from '../components/home/Personalizar'
import type { HomeBlockKey } from '../domain/homeSections'


export function Inicio() {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : ''
  const hasMfa = status.kind === 'ready' && status.hasMfa
  const { data, isPending, isError, refetch } = useHousehold()
  const household = useHouseholdExpenses()
  const bills = useMyBills()
  const today = todayInSaoPaulo()
  const { isVisible, order } = useHomePrefs()


  const upcomingBills = useMemo(() => {
    const in7 = new Date(Date.parse(`${today}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)
    const byId = new Map(bills.rows.map((b) => [b.id, b]))
    return openOccurrences(bills.rows.map(toBill), bills.paidKeys, today, in7 > today ? in7 : today)
      .filter((o) => o.due <= in7)
      .map((o) => ({ ...o, bill: byId.get(o.billId) }))
  }, [bills.rows, bills.paidKeys, today])
  const overdueCount = upcomingBills.filter((o) => o.state === 'overdue').length
  // Mês escolhido no topo: vale para todo o Início (mês passado usa o último dia dele)
  const [params, setParams] = useSearchParams()
  const sel = homeMonth(params.get('mes'), today)
  const chooseMonth = (m: string) => setParams(m >= monthOf(today) ? {} : { mes: m }, { replace: true })
  const { money, loading: loadingMoney } = useHomeMoney(sel.ref)

  if (isPending) return <Esqueleto linhas={3} />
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

  /** Cada bloco do Início, na ordem que a pessoa escolheu em Personalizar. */
  const block = (key: HomeBlockKey, id: string) => {
    switch (key) {
      case 'saldo': {
        const showSaldo = isVisible('saldo')
        // Em mês passado o saldo do fim do mês é o próprio saldo da conta: um cartão só
        const showPrev = isVisible('previsto') && money.hasAccounts && (sel.isCurrent || !showSaldo)
        const showFlow = isVisible('resumo')
        if (!showSaldo && !showPrev && !showFlow) return null
        if (loadingMoney) return <Esqueleto linhas={1} />
        const slides: Slide[] = []
        if (showSaldo || showPrev) slides.push({
          key: 'saldo', name: 'Saldo', node: (
            <div className={`grid gap-3 ${showSaldo && showPrev ? 'grid-cols-2' : ''}`}>
              {showSaldo && <SaldoContas meId={id} at={sel.ref} isCurrent={sel.isCurrent} bank={money.bank} available={money.available} billsDue={money.billsDue} saved={money.saved} />}
              {showPrev && (
                <SaldoPrevisto balance={money.bank} expectedIncome={money.projection.expectedIncome} bills={money.billsDue}
                  invoices={money.invoicesDue} projected={money.projection.projected} monthName={monthLabel(sel.month)}
                  endDay={formatDateBR(cutoffDate(sel.month, 31)).slice(0, 5)} vs={money.projectedVs} isCurrent={sel.isCurrent} usesPlans={money.usesPlans} />
              )}
            </div>
          ),
        })
        if (showFlow) slides.push({
          key: 'fluxo', name: 'Fluxo do mês', node: (
            <FluxoMes meId={id} at={sel.ref} isCurrent={sel.isCurrent} flow={money.flow} incomeVs={money.incomeVs} spendingVs={money.spendingVs}
              flowProjected={money.flowProjected} flowVs={money.flowVs} />
          ),
        })
        return <Carrossel label="Saldo e fluxo do mês" slides={slides} />
      }
      case 'faturas': return isVisible('faturas') && <FaturasCartoes meId={id} today={today} at={sel.ref} isCurrent={sel.isCurrent} />
      case 'analise': return <Analise meId={id} today={today} month={sel.month} householdLoading={household.isPending} isVisible={isVisible} variant="painel" />
      case 'dias30': return sel.isCurrent && isVisible('dias30') && !loadingMoney && <Proximos30 items={money.upcoming} today={today} />
      case 'sugestao': return isVisible('sugestao') && <TopSaving />
    }
  }

  const me = data.people.find((p) => p.id === meId)
  const visibility = whoSeesMyData(meId, data.people, data.grants)

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-muted">{greetingInSaoPaulo()} · {data.household.name}</p>
          <h1 className="text-3xl font-extrabold tracking-tight">Olá, {me?.name ?? 'você'}</h1>
        </div>
      </header>
      <div className="-mt-3 flex flex-wrap items-center gap-2" role="toolbar" aria-label="Mês e média do Início">
        <div className="rounded-full bg-card shadow-[var(--shadow-soft)]">
          <MonthPicker value={sel.month} onChange={chooseMonth} />
        </div>
        <MediaTopo />
        <Personalizar />
        {!sel.isCurrent && (
          <button type="button" onClick={() => chooseMonth(monthOf(today))}
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-brand underline-offset-2 hover:underline">
            Voltar para hoje
          </button>
        )}
      </div>

      {!hasMfa && (
        <Notice tone="warn">
          <strong>Recomendado:</strong> ative a verificação em duas etapas.{' '}
          {me?.role === 'admin' && 'Ela é obrigatória para você ver os dados pessoais dos outros membros. '}
          <Link to="/ajustes" className="underline">Ativar em Ajustes</Link>
        </Notice>
      )}

      {!loadingMoney && money.shortfall && (
        <Notice tone="bad">
          <strong>O saldo pode não cobrir {money.shortfall.title}</strong> em {formatDateBR(money.shortfall.date).slice(0, 5)}:
          faltam <Money cents={money.shortfall.missing} />.{' '}
          <Link to="/planejar?aba=entradas" className="underline">Ver entradas previstas</Link>
        </Notice>
      )}

      {upcomingBills.some((o) => o.state === 'overdue' || o.state === 'today') && (
        <Notice tone="warn">
          <strong>Atenção:</strong>{' '}
          {overdueCount > 0 && `${overdueCount} ${overdueCount === 1 ? 'conta atrasada' : 'contas atrasadas'}. `}
          {upcomingBills.filter((o) => o.state === 'today').length > 0 && `${upcomingBills.filter((o) => o.state === 'today').length} vence(m) hoje. `}
          <Link to="/planejar?aba=contas" className="underline">Ver contas</Link>
        </Notice>
      )}

      <BudgetAlerts today={today} />

      {meId && order.map((key) => <Fragment key={key}>{block(key, meId)}</Fragment>)}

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
  const categories = useCategories()
  const alerts = useBudgetAlerts(today)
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


/** A principal sugestão de economia (visão "Meu"). */
function TopSaving() {
  const s = useSavings('personal')
  const top = s.top[0]
  if (s.loading) return null
  return (
    <section aria-labelledby="principal-sugestao" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="principal-sugestao" className="text-lg font-bold">Principal sugestão</h2>
        <Link to="/planejar?aba=economizar" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver todas em Planejar ›</Link>
      </div>
      {top ? <SavingCard sug={top} view="personal" itemsById={s.itemsById} compact />
        : <p className="text-sm text-muted">Nenhuma sugestão de economia agora. Elas aparecem com pelo menos 3 meses de lançamentos.</p>}
    </section>
  )
}
