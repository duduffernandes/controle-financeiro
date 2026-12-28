import { useMemo, useState } from 'react'
import { labelOf } from '../domain/categoryTree'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useHousehold } from '../data/household'
import { whoSeesMyData } from '../lib/accessSummary'
import { Notice } from '../components/ui'
import { Money } from '../components/Money'
import { MonthPicker } from '../components/MonthPicker'
import { toTx, useAccounts, useCards, useCategories, useHouseholdExpenses, useTransactions } from '../data/finance'
import { availableNow, currentBalance, nextDueDate, openCardDebt } from '../domain/rules'
import { compareMonth, type AverageWindow, type Driver } from '../domain/average'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { monthLabel, monthOf, type YearMonth } from '../lib/months'
import { usePrefs } from '../lib/PrefsContext'
import { StateBadge, toBill, useMyBills } from '../components/plan/ContasPagar'
import { useMonthlyByCategory } from '../components/plan/Orcamento'
import { billsDueThisMonth, budgetStatus, openOccurrences } from '../domain/planning'
import { useBudgets } from '../data/finance'
import { useSavings } from '../components/save/useSavings'
import { SavingCard } from './Economizar'
import { CategoriasMes, FaturasCartoes, ResumoMes, SaldoContaCorrente, costUpTo, shortMonth, useCostEntries } from '../components/home/Painel'
import { ColumnChart } from '../components/charts'
import { monthSeries } from '../domain/dashboard'
import { useHomePrefs } from '../data/homePrefs'
import type { HomeSectionKey } from '../domain/homeSections'
import { Personalizar } from '../components/home/Personalizar'

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const short = (ym: YearMonth) => `${SHORT[Number(ym.slice(5, 7)) - 1] ?? ''}/${ym.slice(2, 4)}`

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
    return { bank, saved, debts, billsDue, available: availableNow(bank, debts.map((d) => d.debt), billsDue), hasAccounts: active.length > 0 }
  }, [accounts.data, cards.data, txs.data, today, bills.rows, bills.paidKeys, meId])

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
          <p className="text-sm text-muted">{data.household.name}</p>
          <h1 className="text-2xl font-bold">Olá, {me?.name ?? 'você'}</h1>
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

      {meId && <MediaCard meId={meId} today={today} householdLoading={household.isPending} isVisible={isVisible} />}

      {isVisible('dias30') && upcomingBills.length > 0 && (
        <section aria-labelledby="vencimentos" className="rounded-xl border border-line bg-card p-4">
          <h2 id="vencimentos" className="mb-2 font-semibold">Contas a pagar nos próximos 7 dias</h2>
          <ul className="flex flex-col divide-y divide-line">
            {upcomingBills.map((o) => o.bill && (
              <li key={`${o.billId}|${o.due}`} className="flex items-center justify-between gap-3 py-2">
                <Link to={`/planejar?aba=contas&de=${o.bill.scope === 'household' ? 'casa' : 'meu'}`} className="min-w-0">
                  <span className="block truncate font-medium">{o.bill.description}{o.bill.scope === 'household' ? ' (Casa)' : ''}</span>
                  <span className="flex items-center gap-2 text-sm text-muted"><StateBadge state={o.state} /> {formatDateBR(o.due)}</span>
                </Link>
                <Money cents={o.amountCents} className="shrink-0 font-medium" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {isVisible('sugestao') && <TopSaving />}

      <section aria-labelledby="privacidade" className="rounded-xl border border-line bg-card p-4">
        <h2 id="privacidade" className="mb-2 font-semibold">Quem vê o quê</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {visibility.map((line) => <li key={line}>{line}</li>)}
          <li>Tudo marcado como Casa é visível para os dois, sem banco, cartão ou saldo.</li>
        </ul>
      </section>
    </div>
  )
}

function MediaCard({ meId, today, householdLoading, isVisible }: { meId: string; today: string; householdLoading: boolean; isVisible: (k: HomeSectionKey) => boolean }) {
  const { prefs, setPrefs } = usePrefs()
  const txs = useTransactions(meId)
  const categories = useCategories()
  const [month, setMonth] = useState<YearMonth>(monthOf(today))
  const view = prefs.averageView
  const window = prefs.averageWindow
  const catName = (id: string | null) => labelOf(categories.data ?? [], id)

  const { entries, dataMonths } = useCostEntries(meId, view)
  const series = useMemo(() => monthSeries(costUpTo(entries, meId), today, dataMonths, window, 6), [entries, meId, today, dataMonths, window])

  const c = useMemo(() => compareMonth({ entries, me: meId, month, today, window, dataMonths }), [entries, meId, month, today, window, dataMonths])
  const label = view === 'me' ? 'Meu custo real' : 'Custo total da casa'
  const listLink = (cat: string | null) => view === 'me'
    ? (cat ? `/lancamentos?mes=${month}&categoria=${cat}` : `/lancamentos?mes=${month}`)
    : `/casa?mes=${month}&categoria=${cat ?? 'none'}#lista-casa`

  const radio = <T extends string | number>(group: string, options: [T, string][], value: T, onChange: (v: T) => void) => (
    <div role="radiogroup" aria-label={group} className="inline-flex rounded-lg border border-line">
      {options.map(([v, text]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`min-h-11 px-3 text-sm first:rounded-l-lg last:rounded-r-lg ${value === v ? 'bg-brand text-brand-ink' : ''}`}>{text}</button>
      ))}
    </div>
  )

  const showMedia = isVisible('media')
  const drivers = (title: string, list: Driver[], sign: '↑' | '↓') => showMedia && list.length > 0 && (
    <div>
      <h3 className="mb-1 text-sm font-medium">{title}</h3>
      <ul className="flex flex-col gap-1 text-sm">
        {list.map((d) => (
          <li key={d.categoryId ?? 'none'}>
            <Link to={listLink(d.categoryId)} className="flex min-h-11 flex-col justify-center rounded-lg px-2 py-1 hover:bg-paper">
              <span className="flex justify-between gap-2">
                <span className="font-medium"><span aria-hidden="true">{sign} </span>{catName(d.categoryId)}</span>
                <Money cents={d.diff} signed className="shrink-0" />
              </span>
              <span className="text-muted"><Money cents={d.current} /> neste mês · média <Money cents={d.average} /></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )

  if (!showMedia && !isVisible('custoMes') && !isVisible('categorias') && !isVisible('rosca')) return null
  return (
    <section aria-labelledby="media" className="flex flex-col gap-4 rounded-xl border-2 border-brand/30 bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="media" className="text-lg font-semibold">Mês contra a média</h2>
        <MonthPicker value={month} onChange={(m) => setMonth(m > monthOf(today) ? monthOf(today) : m)} />
      </div>
      <div className="flex flex-wrap gap-2">
        {radio('Visão', [['me', 'Meu'], ['house', 'Casa']], view, (v) => setPrefs({ averageView: v }))}
        {radio('Meses na média', [[3, '3 meses'], [6, '6 meses'], [12, '12 meses']] as [AverageWindow, string][], window, (v) => setPrefs({ averageWindow: v }))}
      </div>
      <p className="text-sm text-muted">
        {view === 'me'
          ? 'Meu custo real = seus gastos pessoais + sua metade dos gastos da casa (não importa quem pagou).'
          : 'Custo total da casa = tudo que foi marcado como Casa, pelos dois.'}
      </p>

      {householdLoading || txs.isPending ? <p>Carregando…</p> : c.status === 'future' ? null : c.status === 'no-history' ? (
        <div>
          <p className="text-sm text-muted">{label} em {monthLabel(month)}{month === monthOf(today) ? ' (até hoje)' : ''}</p>
          <p className="text-3xl font-semibold"><Money cents={c.current} /></p>
          <Notice>Ainda não há nenhum mês completo antes deste para comparar. A comparação aparece quando houver pelo menos um mês inteiro com lançamentos ou importação.</Notice>
        </div>
      ) : (
        <>
          {showMedia && <div>
            <p className="text-sm text-muted">
              {label} em {monthLabel(month)}{c.mode === 'partial' ? ` até o dia ${c.day}` : ''}
            </p>
            <p className="text-3xl font-semibold"><Money cents={c.currentWithOutside} /></p>
            <p className={`mt-1 text-lg font-semibold ${c.verdict === 'above' ? 'text-bad' : c.verdict === 'below' ? 'text-ok' : ''}`}>
              {c.verdict === 'within' ? (
                <><span aria-hidden="true">≈ </span>Dentro da média{c.pct !== null && ` (${c.pct >= 0 ? '+' : ''}${Math.round(c.pct)}%)`}</>
              ) : (
                <>
                  <span aria-hidden="true">{c.verdict === 'above' ? '↑ ' : '↓ '}</span>
                  <Money cents={Math.abs(c.diff)} /> {c.verdict === 'above' ? 'acima' : 'abaixo'} da sua média
                  {c.pct !== null ? ` (${c.pct > 0 ? '+' : ''}${Math.round(c.pct)}%)` : ' (a média era zero)'}
                </>
              )}
            </p>
            <p className="text-sm text-muted">
              Média {c.mode === 'partial' ? `até o dia ${c.day} ` : ''}de {c.monthsUsed.length} {c.monthsUsed.length === 1 ? 'mês' : 'meses'} ({[...c.monthsUsed].reverse().map(short).join(', ')}): <Money cents={c.average} />.
              {c.monthsUsed.length < window && ` Você escolheu ${window}, mas só há ${c.monthsUsed.length} com dados.`}
            </p>
            {c.missing.length > 0 && (
              <p className="text-sm text-warn">Sem dados em {c.missing.map(short).join(', ')}: {c.missing.length === 1 ? 'ficou' : 'ficaram'} fora da média (mês sem importação não é mês sem gasto).</p>
            )}
            {c.currentWithOutside !== c.current && (
              <p className="text-sm text-muted">Inclui <Money cents={c.currentWithOutside - c.current} /> marcados como “fora da média”, que não entram na comparação (comparado: <Money cents={c.current} />).</p>
            )}
            {c.projection !== null && (
              <p className="mt-1 text-sm"><strong>Estimativa</strong> de fechamento do mês: <Money cents={c.projection} /> <span className="text-muted">(o que já foi gasto + o que costuma vir depois deste dia, ou as parcelas já lançadas, o que for maior)</span></p>
            )}
          </div>}
          {isVisible('custoMes') && <ColumnChart
            caption={`${label} por mês, últimos meses e o mês atual até hoje`}
            columns={[
              ...series.history.map((h) => ({ key: h.month, label: shortMonth(h.month), cents: h.cents, highlight: h.month === month })),
              { key: monthOf(today), label: shortMonth(monthOf(today)), cents: series.vs.current, highlight: month === monthOf(today), note: 'até hoje' },
            ]}
            average={series.fullAverage !== null ? { cents: series.fullAverage, label: `Média de ${window} meses (mês inteiro)` } : null}
          />}
          {isVisible('categorias') && <CategoriasMes drivers={c.all} catName={catName} linkOf={listLink} month={month} partialDay={c.mode === 'partial' ? c.day : null} />}
          <div className="grid gap-4 md:grid-cols-2">
            {drivers('O que puxou para cima', c.up, '↑')}
            {drivers('O que puxou para baixo', c.down, '↓')}
          </div>
        </>
      )}
      <Link to={view === 'me' ? `/lancamentos?mes=${month}` : `/casa?mes=${month}`} className="text-sm underline">
        Ver os lançamentos de {monthLabel(month)}
      </Link>
    </section>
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
