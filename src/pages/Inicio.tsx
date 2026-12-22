import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useHousehold } from '../data/household'
import { whoSeesMyData } from '../lib/accessSummary'
import { Notice } from '../components/ui'
import { Money } from '../components/Money'
import { MonthPicker } from '../components/MonthPicker'
import { toTx, useAccounts, useCards, useCategories, useHouseholdExpenses, useTransactions } from '../data/finance'
import { availableNow, currentBalance, nextDueDate, openCardDebt, spendingEffect } from '../domain/rules'
import { compareMonth, type AverageWindow, type Driver, type Entry } from '../domain/average'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { monthLabel, monthOf, type YearMonth } from '../lib/months'
import { usePrefs } from '../lib/PrefsContext'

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
  const today = todayInSaoPaulo()

  const money = useMemo(() => {
    const all = (txs.data ?? []).map(toTx)
    const active = (accounts.data ?? []).filter((a) => !a.archived)
    const bal = (types: string[]) => active.filter((a) => types.includes(a.type)).reduce((s, a) => s + currentBalance(
      { id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }, all, today), 0)
    const bank = bal(['checking', 'cash'])
    const saved = bal(['savings', 'investment'])
    const debts = (cards.data ?? []).filter((c) => !c.archived).map((c) => ({ card: c, debt: openCardDebt(all, c.id, today), due: nextDueDate(today, c.due_day) }))
    return { bank, saved, debts, available: availableNow(bank, debts.map((d) => d.debt)), hasAccounts: active.length > 0 }
  }, [accounts.data, cards.data, txs.data, today])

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
      <header>
        <p className="text-sm text-muted">{data.household.name}</p>
        <h1 className="text-2xl font-semibold">Olá, {me?.name ?? 'você'}</h1>
      </header>

      {!hasMfa && (
        <Notice tone="warn">
          <strong>Recomendado:</strong> ative a verificação em duas etapas.{' '}
          {me?.role === 'admin' && 'Ela é obrigatória para você ver os dados pessoais dos outros membros. '}
          <Link to="/ajustes" className="underline">Ativar em Ajustes</Link>
        </Notice>
      )}

      <section aria-labelledby="dinheiro" className="grid grid-cols-2 gap-3">
        <h2 id="dinheiro" className="sr-only">Seu dinheiro agora</h2>
        {loadingMoney ? <p>Carregando…</p> : !money.hasAccounts ? (
          <div className="col-span-2"><Notice>Cadastre suas contas para ver saldo e disponível. <Link to="/contas" className="underline">Cadastrar</Link></Notice></div>
        ) : (
          <>
            <Link to="/contas" className="rounded-xl border border-line bg-card p-4 hover:bg-paper">
              <span className="block text-sm text-muted">Disponível de verdade</span>
              <span className="block text-xl font-semibold sm:text-3xl"><Money cents={money.available} /></span>
              <span className="mt-1 hidden text-sm text-muted sm:block">Saldo das contas menos faturas em aberto. Contas a pagar entram no Planejamento.</span>
            </Link>
            <Link to="/contas" className="rounded-xl border border-line bg-card p-4 hover:bg-paper">
              <span className="block text-sm text-muted">Saldo bancário<span className="hidden sm:inline"> (conta corrente e dinheiro)</span></span>
              <span className="block text-xl font-semibold sm:text-2xl"><Money cents={money.bank} /></span>
              <span className="mt-1 hidden text-sm text-muted sm:block">
                O que de fato está nas contas, inclusive 100% do que você pagou pela casa.
                {money.saved !== 0 && <> Guardado (poupança e investimentos): <Money cents={money.saved} />.</>}
              </span>
            </Link>
          </>
        )}
      </section>

      {meId && <MediaCard meId={meId} today={today} householdLoading={household.isPending} />}

      {money.debts.some((d) => d.debt > 0) && (
        <section aria-labelledby="vencimentos" className="rounded-xl border border-line bg-card p-4">
          <h2 id="vencimentos" className="mb-2 font-semibold">Próximos vencimentos</h2>
          <ul className="flex flex-col divide-y divide-line">
            {money.debts.filter((d) => d.debt > 0).sort((a, b) => a.due.localeCompare(b.due)).map((d) => (
              <li key={d.card.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium">Fatura {d.card.nickname}</span>
                  <span className="block text-sm text-muted">
                    vence {d.due === today ? 'hoje' : `em ${formatDateBR(d.due)}`} · em aberto até hoje
                  </span>
                </span>
                <Money cents={d.debt} className="shrink-0 font-medium" />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="privacidade" className="rounded-xl border border-line bg-card p-4">
        <h2 id="privacidade" className="mb-2 font-semibold">Quem vê o quê</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {visibility.map((line) => <li key={line}>{line}</li>)}
          <li>Tudo marcado como Casa é visível para os dois, sem banco, cartão ou saldo.</li>
        </ul>
      </section>

      <p className="text-sm text-muted">Orçamentos, contas a pagar e metas chegam no Planejamento; sugestões de economia, logo depois.</p>
    </div>
  )
}

function MediaCard({ meId, today, householdLoading }: { meId: string; today: string; householdLoading: boolean }) {
  const { prefs, setPrefs } = usePrefs()
  const txs = useTransactions(meId)
  const household = useHouseholdExpenses()
  const categories = useCategories()
  const [month, setMonth] = useState<YearMonth>(monthOf(today))
  const view = prefs.averageView
  const window = prefs.averageWindow
  const catName = (id: string | null) => categories.data?.find((c) => c.id === id)?.name ?? 'Sem categoria'

  const { entries, dataMonths } = useMemo(() => {
    const hh = household.data ?? []
    if (view === 'house') {
      return {
        entries: hh.map((h): Entry => ({ date: h.date, cents: h.amount_cents, categoryId: h.category_id, outsideAverage: h.outside_average, paidBy: null })),
        dataMonths: new Set(hh.map((h) => monthOf(h.date))),
      }
    }
    const mine = (txs.data ?? []).filter((t) => t.scope === 'personal')
      .map((t): Entry | null => {
        const v = spendingEffect(toTx(t))
        return v === 0 ? null : { date: t.date, cents: v, categoryId: t.category_id, outsideAverage: t.outside_average, paidBy: null }
      }).filter((e): e is Entry => e !== null)
    const shared = hh.map((h): Entry => ({ date: h.date, cents: h.amount_cents, categoryId: h.category_id, outsideAverage: h.outside_average, paidBy: h.paid_by }))
    return {
      entries: [...mine, ...shared],
      dataMonths: new Set([...(txs.data ?? []).map((t) => monthOf(t.date)), ...hh.map((h) => monthOf(h.date))]),
    }
  }, [view, txs.data, household.data])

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

  const drivers = (title: string, list: Driver[], sign: '↑' | '↓') => list.length > 0 && (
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
          <div>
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
          </div>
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
