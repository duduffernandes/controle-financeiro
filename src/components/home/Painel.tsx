import { useMemo } from 'react'
import { Link } from 'react-router'
import { toTx, useAccounts, useCards, useHouseholdExpenses, useTransactions } from '../../data/finance'
import { costOf, cutoffDate, type Driver, type Entry } from '../../domain/average'
import { balanceVsAverage, cardSummary, dailyBalances, monthSeries } from '../../domain/dashboard'
import { cardInvoices } from '../../domain/planning'
import { spendingEffect } from '../../domain/rules'
import type { Account } from '../../domain/types'
import { formatDateBR } from '../../lib/dates'
import type { Cents } from '../../lib/money'
import { monthLabel, monthOf, shiftMonth, type YearMonth } from '../../lib/months'
import { usePrefs } from '../../lib/PrefsContext'
import { BalanceLine, ColumnChart, Delta, Sparkline, type Column } from '../charts'
import { Money } from '../Money'
import { Notice } from '../ui'

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const shortMonth = (ym: YearMonth) => `${SHORT[Number(ym.slice(5, 7)) - 1] ?? ''}/${ym.slice(2, 4)}`
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Gastos para comparação: "me" = pessoais + Casa (minha parte, pela regra do acerto); "house" = tudo da Casa. */
export function useCostEntries(meId: string, view: 'me' | 'house') {
  const txs = useTransactions(meId)
  const household = useHouseholdExpenses()
  return useMemo(() => {
    const hh = household.data ?? []
    if (view === 'house') {
      return {
        entries: hh.map((h): Entry => ({ date: h.date, cents: h.amount_cents, categoryId: h.category_id, outsideAverage: h.outside_average, paidBy: null })),
        dataMonths: new Set(hh.map((h) => monthOf(h.date))),
        loading: household.isPending,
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
      loading: txs.isPending || household.isPending,
    }
  }, [view, txs.data, txs.isPending, household.data, household.isPending])
}

/** Soma até o dia `day` do mês (sem os gastos "fora da média"), pela regra do custo real. */
export function costUpTo(entries: Entry[], me: string) {
  const byMonth = new Map<YearMonth, Entry[]>()
  for (const e of entries) byMonth.set(monthOf(e.date), [...(byMonth.get(monthOf(e.date)) ?? []), e])
  return (m: YearMonth, day: number) => {
    const cut = cutoffDate(m, day)
    return costOf((byMonth.get(m) ?? []).filter((e) => e.date <= cut && !e.outsideAverage), me)
  }
}

// ----------------------------------------------------------------------------
// Saldo da conta corrente (destaque)
// ----------------------------------------------------------------------------
export function SaldoContaCorrente({ meId, today, available, billsDue, saved }: {
  meId: string; today: string; available: Cents; billsDue: Cents; saved: Cents
}) {
  const { prefs } = usePrefs()
  const accounts = useAccounts(meId)
  const txs = useTransactions(meId)
  const window = prefs.averageWindow

  const data = useMemo(() => {
    const all = (txs.data ?? []).map(toTx)
    const active = (accounts.data ?? []).filter((a) => !a.archived)
    const checking = active.filter((a) => a.type === 'checking')
    const cash = active.filter((a) => a.type === 'cash')
    const lite = (a: (typeof active)[number]): Account => ({ id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date })
    const dataMonths = new Set((txs.data ?? []).map((t) => monthOf(t.date)))
    const vs = balanceVsAverage(checking.map(lite), all, today, dataMonths, window)
    const from = new Date(Date.parse(`${today}T12:00:00Z`) - 89 * 86_400_000).toISOString().slice(0, 10)
    const series = checking.length ? dailyBalances(checking.map(lite), all, from, today) : []
    const perAccount = checking.map((a) => ({ id: a.id, nickname: a.nickname, institution: a.institution, cents: balanceVsAverage([lite(a)], all, today, new Set()).current }))
    const cashTotal = cash.reduce((s, a) => s + balanceVsAverage([lite(a)], all, today, new Set()).current, 0)
    const monthEnds = [3, 2, 1].map((k) => {
      const m = shiftMonth(monthOf(today), -k)
      const d = cutoffDate(m, 31)
      return { label: `Fim de ${monthLabel(m).toLowerCase()}`, cents: series.find((p) => p.date === d)?.cents ?? null }
    }).filter((r): r is { label: string; cents: number } => r.cents !== null)
    return { vs, series, perAccount, cashTotal, hasChecking: checking.length > 0, hasAny: active.length > 0, monthEnds }
  }, [accounts.data, txs.data, today, window])

  if (accounts.isPending || txs.isPending) return <section className="rounded-2xl border border-line bg-card p-5"><p>Carregando…</p></section>
  if (!data.hasAny) {
    return <Notice>Cadastre suas contas para ver saldo e disponível. <Link to="/contas" className="underline">Cadastrar</Link></Notice>
  }
  const day = Number(today.slice(8, 10))

  return (
    <section aria-labelledby="saldo-cc" className="flex min-w-0 flex-col gap-4 rounded-2xl border-2 border-brand/30 bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="saldo-cc" className="text-sm font-medium text-muted">Saldo em conta corrente</h2>
          <p className="text-5xl font-semibold leading-tight tracking-tight"><Money cents={data.vs.current} /></p>
          <p className="mt-1"><Delta vs={data.vs} goodWhen="up" what={`da média do dia ${day}`} /></p>
          {data.vs.average !== null && (
            <p className="text-sm text-muted">
              Média do saldo no dia {day} dos últimos {plural(data.vs.periods, 'mês', 'meses')} com dados: <Money cents={data.vs.average} />.
            </p>
          )}
        </div>
        <Link to="/contas" className="flex min-w-[12rem] flex-col rounded-xl border border-line p-3 hover:bg-paper">
          <span className="text-sm text-muted">Disponível de verdade</span>
          <span className="text-2xl font-semibold"><Money cents={available} /></span>
          <span className="text-xs text-muted">saldo{data.cashTotal ? ' + dinheiro' : ''} − faturas em aberto − contas até o fim do mês{billsDue > 0 && <> (<Money cents={billsDue} />)</>}</span>
        </Link>
      </div>

      {data.series.length > 1 && (
        <BalanceLine
          points={data.series.map((p) => ({ date: p.date, label: ddmm(p.date), cents: p.cents }))}
          average={data.vs.average !== null ? { cents: data.vs.average, label: `Média do saldo no dia ${day}` } : null}
          caption="Saldo em conta corrente nos últimos 90 dias"
          tableRows={[...data.monthEnds, { label: 'Hoje', cents: data.vs.current }]}
        />
      )}

      {(data.perAccount.length > 1 || data.cashTotal !== 0 || saved !== 0) && (
        <ul className="flex flex-col divide-y divide-line border-t border-line text-sm">
          {data.perAccount.length > 1 && data.perAccount.map((a) => (
            <li key={a.id} className="flex justify-between gap-2 py-2"><span className="min-w-0 truncate">{a.nickname} <span className="text-muted">· {a.institution}</span></span><Money cents={a.cents} className="shrink-0 whitespace-nowrap font-medium" /></li>
          ))}
          {data.cashTotal !== 0 && <li className="flex justify-between gap-2 py-2"><span>Dinheiro em espécie</span><Money cents={data.cashTotal} /></li>}
          {saved !== 0 && <li className="flex justify-between gap-2 py-2"><span className="text-muted">Guardado (poupança e investimentos)</span><Money cents={saved} className="shrink-0 whitespace-nowrap" /></li>}
        </ul>
      )}
      {!data.hasChecking && <p className="text-sm text-muted">Nenhuma conta corrente cadastrada.</p>}
    </section>
  )
}

// ----------------------------------------------------------------------------
// Faturas de cada cartão
// ----------------------------------------------------------------------------
export function FaturasCartoes({ meId, today }: { meId: string; today: string }) {
  const { prefs } = usePrefs()
  const cards = useCards(meId)
  const txs = useTransactions(meId)
  const window = prefs.averageWindow
  const list = useMemo(() => {
    const all = (txs.data ?? []).map(toTx)
    return (cards.data ?? []).filter((c) => !c.archived).map((c) => {
      const lite = { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }
      const closed = cardInvoices(all, lite, today).filter((i) => i.state === 'closed')
      return { card: c, s: cardSummary(all, lite, today, window), closed }
    })
  }, [cards.data, txs.data, today, window])

  if (cards.isPending || txs.isPending || list.length === 0) return null
  const totalOpen = list.reduce((s, x) => s + x.s.total, 0)

  return (
    <section aria-labelledby="faturas-home" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="faturas-home" className="text-lg font-semibold">Faturas dos cartões</h2>
        {list.length > 1 && <span className="text-sm text-muted">Total em aberto: <Money cents={totalOpen} className="font-medium text-ink" /></span>}
      </div>
      <ul className={`grid gap-3 ${list.length > 1 ? 'md:grid-cols-2' : ''}`}>
        {list.map(({ card, s, closed }) => {
          const columns: Column[] = [
            ...s.history.map((h) => ({ key: h.month, label: shortMonth(h.month), cents: h.total })),
            { key: s.month, label: shortMonth(s.month), cents: s.total, highlight: true, note: 'aberta, até agora' },
          ]
          return (
            <li key={card.id} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold">{card.nickname}{card.last4 ? <span className="font-normal text-muted"> ·•••{card.last4}</span> : null}</h3>
                  <p className="text-sm text-muted">Fatura de {monthLabel(s.month).toLowerCase()} · fecha {ddmm(s.closing)} · vence {formatDateBR(s.due)}</p>
                </div>
                <Link to="/planejar?aba=parcelas" className="shrink-0 text-sm underline">Detalhes</Link>
              </div>
              <div>
                <p className="text-sm text-muted">Fatura aberta</p>
                <p className="text-3xl font-semibold"><Money cents={s.total} /></p>
                <p><Delta vs={s.vs} goodWhen="down" /></p>
                {s.vs.average !== null && (
                  <p className="text-sm text-muted">
                    Até o {s.elapsedDays + 1}º dia do ciclo: <Money cents={s.vs.current} />, contra média de <Money cents={s.vs.average} /> nas {plural(s.vs.periods, 'fatura anterior', 'faturas anteriores')} no mesmo ponto.
                  </p>
                )}
              </div>
              {closed.map((i) => (
                <p key={i.month} className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn">
                  <strong>Fatura fechada a pagar:</strong> <Money cents={i.total - i.paid} /> · vence {formatDateBR(i.due)}
                </p>
              ))}
              {columns.length > 1 && (
                <ColumnChart columns={columns} caption={`Faturas do cartão ${card.nickname} por mês`}
                  average={s.fullAverage !== null ? { cents: s.fullAverage, label: `Média das ${s.vs.periods || 3} faturas anteriores` } : null} height={130} />
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ----------------------------------------------------------------------------
// Resumo do mês: cartões com indicador contra a média e tendência
// ----------------------------------------------------------------------------
export function ResumoMes({ meId, today }: { meId: string; today: string }) {
  const { prefs } = usePrefs()
  const window = prefs.averageWindow
  const me = useCostEntries(meId, 'me')
  const house = useCostEntries(meId, 'house')
  const txs = useTransactions(meId)

  const tiles = useMemo(() => {
    const myCost = costUpTo(me.entries, meId)
    const houseCost = costUpTo(house.entries, meId)
    const income = new Map<YearMonth, { date: string; cents: number }[]>()
    for (const t of txs.data ?? []) if (t.kind === 'income') income.set(monthOf(t.date), [...(income.get(monthOf(t.date)) ?? []), { date: t.date, cents: t.amount_cents }])
    const incomeUpTo = (m: YearMonth, day: number) => (income.get(m) ?? []).filter((e) => e.date <= cutoffDate(m, day)).reduce((s, e) => s + e.cents, 0)
    const mk = (label: string, fn: (m: YearMonth, d: number) => number, dataMonths: Set<YearMonth>, goodWhen: 'up' | 'down', to: string) =>
      ({ label, goodWhen, to, ...monthSeries(fn, today, dataMonths, window, 6) })
    return [
      mk('Meu custo no mês', myCost, me.dataMonths, 'down', `/lancamentos?mes=${monthOf(today)}`),
      mk('Receitas no mês', incomeUpTo, me.dataMonths, 'up', `/lancamentos?mes=${monthOf(today)}`),
      mk('Sobra do mês', (m, d) => incomeUpTo(m, d) - myCost(m, d), me.dataMonths, 'up', `/lancamentos?mes=${monthOf(today)}`),
      mk('Gastos da Casa', houseCost, house.dataMonths, 'down', `/casa?mes=${monthOf(today)}`),
    ]
  }, [me.entries, me.dataMonths, house.entries, house.dataMonths, txs.data, meId, today, window])

  if (me.loading || house.loading) return null
  const day = Number(today.slice(8, 10))

  return (
    <section aria-labelledby="resumo-mes" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="resumo-mes" className="text-lg font-semibold">{monthLabel(monthOf(today))} até o dia {day}</h2>
        <span className="text-sm text-muted">comparado com a média de {window} meses no mesmo dia</span>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {tiles.map((t) => (
          <li key={t.label}>
            <Link to={t.to} className="flex h-full min-w-0 flex-col gap-1 rounded-xl border border-line bg-card p-4 hover:bg-paper">
              <span className="text-sm text-muted">{t.label}</span>
              <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="whitespace-nowrap text-2xl font-semibold"><Money cents={t.vs.current} /></span>
                <Sparkline values={[...t.history.map((h) => h.cents), t.vs.current]}
                  label={`Tendência dos últimos meses: ${t.history.filter((h) => h.cents !== null).length} meses completos e o mês atual em destaque`} />
              </span>
              <Delta vs={t.vs} goodWhen={t.goodWhen} compact />
              {t.vs.average !== null && <span className="text-xs text-muted">média até o dia {day}: <Money cents={t.vs.average} /></span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ----------------------------------------------------------------------------
// Categorias do mês × média (lista com barra e marca da média)
// ----------------------------------------------------------------------------
export function CategoriasMes({ drivers, catName, linkOf, month, partialDay }: {
  drivers: Driver[]; catName: (id: string | null) => string; linkOf: (id: string | null) => string; month: YearMonth; partialDay: number | null
}) {
  const rows = drivers.filter((d) => d.current > 0 || d.average > 0).slice(0, 6)
  if (rows.length === 0) return null
  const max = Math.max(...rows.map((r) => Math.max(r.current, r.average)), 1)
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Categorias em {monthLabel(month).toLowerCase()}{partialDay ? ` até o dia ${partialDay}` : ''} <span className="font-normal text-muted">· a marca mostra a média</span></h3>
      <ul className="flex flex-col gap-1">
        {rows.map((d) => {
          const pct = d.average > 0 ? Math.round((d.diff / d.average) * 100) : null
          const within = pct !== null && Math.abs(pct) <= 5
          const up = d.diff > 0
          return (
            <li key={d.categoryId ?? 'none'}>
              <Link to={linkOf(d.categoryId)} className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-1 hover:bg-paper sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
                <span className="col-start-1 row-start-1 truncate text-sm font-medium">{catName(d.categoryId)}</span>
                <span className="relative col-span-2 col-start-1 row-start-2 h-2.5 rounded-full bg-line sm:col-span-1 sm:col-start-2 sm:row-start-1" aria-hidden="true">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${(d.current / max) * 100}%` }} />
                  {d.average > 0 && <span className="absolute -top-1 h-4.5 w-0.5 rounded bg-ink" style={{ left: `calc(${(d.average / max) * 100}% - 1px)` }} />}
                </span>
                <span className="col-start-2 row-start-1 whitespace-nowrap text-right text-sm sm:col-start-3">
                  <Money cents={d.current} className="font-medium" />{' '}
                  {d.average > 0 && (
                    <span className={within ? 'text-muted' : up ? 'text-bad' : 'text-ok'}>
                      <span aria-hidden="true">{within ? '≈' : up ? '↑' : '↓'}</span>
                      <span className="sr-only">{within ? 'dentro da média' : up ? 'acima da média' : 'abaixo da média'}</span>
                      {pct !== null && ` ${pct > 0 ? '+' : ''}${pct}%`}
                    </span>
                  )}
                  {d.average === 0 && <span className="text-muted"> novo</span>}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
