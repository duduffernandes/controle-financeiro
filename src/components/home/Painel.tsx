import type { CostView } from '../../domain/costView'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { toTx, useAccounts, useCards, useHouseholdExpenses, useTransactions, type AccountRow, type CardRow } from '../../data/finance'
import { costOf, cutoffDate, type Entry } from '../../domain/average'
import { balanceAt, balanceVsAverage, cardSummary, dailyBalances, monthSeries, type VsAverage } from '../../domain/dashboard'
import { cardInvoices, type Invoice } from '../../domain/planning'
import { spendingEffect } from '../../domain/rules'
import type { Account } from '../../domain/types'
import { formatDateBR } from '../../lib/dates'
import { formatCents, type Cents } from '../../lib/money'
import { monthLabel, monthOf, shiftMonth, type YearMonth } from '../../lib/months'
import { usePrefs } from '../../lib/PrefsContext'
import { BalanceLine, ColumnChart, Delta, type Column } from '../charts'
import { Money } from '../Money'
import { Card, DetailsToggle, Esqueleto, Notice } from '../ui'
import { Icon } from '../icons'
import { JaPaguei, PagarTodas } from './JaPaguei'

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const shortMonth = (ym: YearMonth) => `${SHORT[Number(ym.slice(5, 7)) - 1] ?? ''}/${ym.slice(2, 4)}`
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Gastos para comparação: "me" = pessoais + Casa (minha parte, pela regra do acerto); "own" = só pessoais; "house" = tudo da Casa. */
export function useCostEntries(meId: string, view: CostView) {
  const txs = useTransactions(meId)
  const household = useHouseholdExpenses()
  return useMemo(() => {
    const hh = household.data ?? []
    if (view === 'house') {
      return {
        entries: hh.map((h): Entry => ({ date: h.date, cents: h.amount_cents, categoryId: h.category_id, outsideAverage: h.outside_average, paidBy: null, description: h.description })),
        dataMonths: new Set(hh.map((h) => monthOf(h.date))),
        loading: household.isPending,
      }
    }
    const mine = (txs.data ?? []).filter((t) => t.scope === 'personal')
      .map((t): Entry | null => {
        const v = spendingEffect(toTx(t))
        return v === 0 ? null : { date: t.date, cents: v, categoryId: t.category_id, outsideAverage: t.outside_average, paidBy: null, description: t.description }
      }).filter((e): e is Entry => e !== null)
    const shared = view === 'own' ? [] : hh.map((h): Entry => ({ date: h.date, cents: h.amount_cents, categoryId: h.category_id, outsideAverage: h.outside_average, paidBy: h.paid_by, description: h.description }))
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
// Saldo nas contas (corrente + dinheiro) na data de referência
// ----------------------------------------------------------------------------
/** Saldo (corrente + dinheiro) na data, a média do saldo no mesmo dia e a série diária desde o dia 1º de N meses atrás. */
export function useSaldoContas(meId: string, at: string) {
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
    const vs = balanceVsAverage([...checking, ...cash].map(lite), all, at, dataMonths, window)
    const from = `${shiftMonth(monthOf(at), -window)}-01`
    const series = checking.length ? dailyBalances(checking.map(lite), all, from, at) : []
    const perAccount = checking.map((a) => ({ id: a.id, nickname: a.nickname, institution: a.institution, cents: balanceAt(lite(a), all, at) }))
    const cashTotal = cash.reduce((s, a) => s + balanceAt(lite(a), all, at), 0)
    const monthEnds = Array.from({ length: window }, (_, i) => window - i).map((k) => {
      const m = shiftMonth(monthOf(at), -k)
      const d = cutoffDate(m, 31)
      return { label: `Fim de ${monthLabel(m).toLowerCase()}`, cents: series.find((p) => p.date === d)?.cents ?? null }
    }).filter((r): r is { label: string; cents: number } => r.cents !== null)
    const overdraft = checking.reduce((s, a) => s + (a.overdraft_limit_cents ?? 0), 0)
    return { from, vs, series, perAccount, cashTotal, overdraft, accounts: checking.length + cash.length, hasAny: active.length > 0, monthEnds }
  }, [accounts.data, txs.data, at, window])
  return { data, loading: accounts.isPending || txs.isPending }
}

export function SaldoContas({ meId, at, isCurrent, bank, available, billsDue, saved, alwaysOpen = false }: {
  meId: string; at: string; isCurrent: boolean; bank: Cents; available: Cents; billsDue: Cents; saved: Cents
  /** Dentro da janela "Ver detalhes": já aberto, sem o botão */
  alwaysOpen?: boolean
}) {
  const { data, loading } = useSaldoContas(meId, at)
  const [opened, setOpen] = useState(false)
  const open = alwaysOpen || opened

  if (loading) return <Esqueleto linhas={1} />
  if (!data.hasAny) {
    return <div className="col-span-2"><Notice>Cadastre suas contas para ver saldo e disponível. <Link to="/contas" className="underline">Cadastrar</Link></Notice></div>
  }
  const day = Number(at.slice(8, 10))
  const title = data.accounts > 1 ? 'Saldo nas contas' : 'Saldo na conta'

  return (
    <Card aria-labelledby="saldo-cc" className={`flex min-w-0 flex-col gap-2 bg-gradient-to-br from-card to-card2 ${open && !alwaysOpen ? 'col-span-2' : ''}`}>
      <h2 id="saldo-cc" className="flex items-center gap-2 text-sm font-semibold text-muted"><Icon name="wallet" size={18} className="shrink-0 text-brand" />{title}</h2>
      <p className="leading-none"><Money cents={bank} size="tile" /></p>
      {isCurrent ? (
        <p className="text-sm font-semibold text-ok">
          <span aria-hidden="true">≈ </span><Money cents={available} /> livres depois de pagar as faturas{billsDue > 0 ? ' e contas' : ''}
        </p>
      ) : <p className="text-sm text-muted">No fim de {monthLabel(monthOf(at)).toLowerCase()}</p>}
      <p><Delta vs={data.vs} goodWhen="up" compact /></p>
      {!alwaysOpen && <DetailsToggle open={open} onToggle={() => setOpen(!open)} what="do saldo" controls="saldo-cc-detalhes" />}
      {open && <div id="saldo-cc-detalhes" className="flex flex-col gap-4">
      {data.vs.average !== null && (
        <p className="text-sm text-muted">
          Média do saldo no dia {day} dos últimos {plural(data.vs.periods, 'mês', 'meses')} com dados: <Money cents={data.vs.average} />.
        </p>
      )}
      {isCurrent && (
        <p className="text-sm text-muted">
          Livre = saldo da conta corrente − faturas em aberto − contas até o fim do mês{billsDue > 0 && <> (<Money cents={billsDue} />)</>}.
        </p>
      )}
      {data.series.length > 1 && (
        <BalanceLine
          points={data.series.map((p) => ({ date: p.date, label: ddmm(p.date), cents: p.cents }))}
          average={data.vs.average !== null ? { cents: data.vs.average, label: `Média do saldo no dia ${day}` } : null}
          caption={`Saldo em conta corrente de ${formatDateBR(data.from)} até ${formatDateBR(at)}`}
          tableRows={[...data.monthEnds, { label: isCurrent ? 'Hoje' : formatDateBR(at), cents: data.vs.current }]}
        />
      )}
      {(data.perAccount.length > 1 || data.cashTotal !== 0 || saved !== 0 || data.overdraft > 0) && (
        <ul className="flex flex-col divide-y divide-line border-t border-line text-sm">
          {data.perAccount.length > 1 && data.perAccount.map((a) => (
            <li key={a.id} className="flex justify-between gap-2 py-2"><span className="min-w-0 truncate">{a.nickname} <span className="text-muted">· {a.institution}</span></span><Money cents={a.cents} className="shrink-0 whitespace-nowrap font-medium" /></li>
          ))}
          {data.cashTotal !== 0 && <li className="flex justify-between gap-2 py-2"><span>Dinheiro em espécie</span><Money cents={data.cashTotal} /></li>}
          {data.overdraft > 0 && <li className="flex justify-between gap-2 py-2"><span className="text-muted">Limite da conta (cheque especial, fora do livre)</span><Money cents={data.overdraft} className="shrink-0 whitespace-nowrap" /></li>}
          {saved !== 0 && <li className="flex justify-between gap-2 py-2"><span className="text-muted">Guardado (poupança e investimentos)</span><Money cents={saved} className="shrink-0 whitespace-nowrap" /></li>}
        </ul>
      )}
      <Link to="/contas" className="text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver contas</Link>
      </div>}
    </Card>
  )
}

// ----------------------------------------------------------------------------
// Faturas de cada cartão: resumidas, com detalhes ao abrir
// ----------------------------------------------------------------------------
/** Cada cartão ativo com o resumo da fatura na data escolhida e as faturas fechadas/aberta de hoje. */
export function useCardList(meId: string, today: string, at: string, isCurrent: boolean) {
  const { prefs } = usePrefs()
  const cards = useCards(meId)
  const accounts = useAccounts(meId)
  const txs = useTransactions(meId)
  const window = prefs.averageWindow
  const list = useMemo(() => {
    const all = (txs.data ?? []).map(toTx)
    return (cards.data ?? []).filter((c) => !c.archived).map((c) => {
      const lite = { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }
      // Situação (paga ou não) sempre pelos pagamentos até hoje; o valor e a média, pela data escolhida
      const invoices = cardInvoices(all, lite, today)
      const s = cardSummary(all, lite, at, window, window)
      const closed = isCurrent ? invoices.filter((i) => i.state === 'closed') : []
      const open = isCurrent ? invoices.find((i) => i.state === 'open') ?? null : null
      const chosen = invoices.find((i) => i.month === s.month) ?? null
      return { card: c, s, closed, open, chosen }
    })
  }, [cards.data, txs.data, today, at, isCurrent, window])
  return { list, accounts: accounts.data ?? [], loading: cards.isPending || txs.isPending }
}

export function FaturasCartoes({ meId, today, at, isCurrent }: { meId: string; today: string; at: string; isCurrent: boolean }) {
  const { list, accounts, loading } = useCardList(meId, today, at, isCurrent)
  if (loading || list.length === 0) return null
  const totalOpen = list.reduce((s, x) => s + x.s.total, 0)

  return (
    <section aria-labelledby="faturas-home" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="faturas-home" className="text-lg font-bold">Faturas dos cartões</h2>
        {list.length > 1 && <span className="text-sm text-muted">Total: <Money cents={totalOpen} className="font-medium text-ink" /></span>}
      </div>
      <ul className={`grid gap-3 ${list.length > 1 ? 'md:grid-cols-2' : ''}`}>
        {list.map((x) => <CartaoResumo key={x.card.id} {...x} accounts={accounts} isCurrent={isCurrent} />)}
      </ul>
    </section>
  )
}

function CartaoResumo({ card, s, closed, open, chosen, accounts, isCurrent }: {
  card: CardRow; s: ReturnType<typeof cardSummary>; closed: Invoice[]; open: Invoice | null; chosen: Invoice | null; accounts: AccountRow[]; isCurrent: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const id = `cartao-${card.id}`
  const owed = closed.reduce((t, i) => t + i.total - i.paid, 0)
  const paid = chosen !== null && chosen.total > 0 && chosen.paid >= chosen.total
  return (
    <li className={`flex min-w-0 flex-col gap-2 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] ${expanded ? 'md:col-span-2' : ''}`}>
      <h3 className="flex min-w-0 items-center gap-2 font-bold">
        <Icon name="card" size={18} className="shrink-0 text-brand" />
        <span className="truncate">{card.nickname}</span>
        {card.last4 && <span className="shrink-0 font-normal text-muted"><span className="sr-only">final </span>•••{card.last4}</span>}
      </h3>
      <div>
        <p className="text-sm text-muted">{isCurrent ? 'Fatura aberta' : `Fatura de ${monthLabel(s.month).toLowerCase()}`}</p>
        <p className="leading-none"><Money cents={s.total} size="tile" /></p>
      </div>
      <p><Delta vs={s.vs} goodWhen="down" compact /></p>
      <p className="text-xs text-muted">Fecha {ddmm(s.closing)} · vence {ddmm(s.due)}</p>
      {!isCurrent && chosen && chosen.total > 0 && (
        <p className={`text-sm font-semibold ${paid ? 'text-ok' : 'text-warn'}`}>{paid ? 'Paga' : `Falta pagar ${formatCents(chosen.total - chosen.paid)}`}</p>
      )}
      {closed.length > 0 && !expanded && (
        <p className="flex items-center gap-1.5 rounded-2xl bg-warn-bg px-3 py-2 text-sm text-ink">
          <Icon name="risk" size={16} className="shrink-0 text-warn" />
          <span>{closed.length === 1 ? 'Fatura fechada a pagar' : `${closed.length} faturas fechadas a pagar`}: <Money cents={owed} className="font-semibold" /></span>
        </p>
      )}
      <DetailsToggle open={expanded} onToggle={() => setExpanded(!expanded)} what={`do cartão ${card.nickname}`} controls={id} />
      {expanded && <CartaoDetalhes id={id} card={card} s={s} closed={closed} open={open} accounts={accounts} isCurrent={isCurrent} />}
    </li>
  )
}

/** O que abre em "Ver detalhes" de um cartão: comparação no mesmo ponto do ciclo, Já paguei, fechadas, gráfico e link. */
export function CartaoDetalhes({ id, card, s, closed, open, accounts, isCurrent }: {
  id?: string; card: CardRow; s: ReturnType<typeof cardSummary>; closed: Invoice[]; open: Invoice | null; accounts: AccountRow[]; isCurrent: boolean
}) {
  const columns: Column[] = [
    ...s.history.map((h) => ({ key: h.month, label: shortMonth(h.month), cents: h.total })),
    { key: s.month, label: shortMonth(s.month), cents: s.total, highlight: true, note: isCurrent ? 'aberta, até agora' : 'escolhida' },
  ]
  return (
        <div id={id} className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Fatura de {monthLabel(s.month).toLowerCase()} · fecha {formatDateBR(s.closing)} · vence {formatDateBR(s.due)}.
            {s.vs.average !== null && <> Até o {s.elapsedDays + 1}º dia do ciclo: <Money cents={s.vs.current} />, contra média de <Money cents={s.vs.average} /> nas {plural(s.vs.periods, 'fatura anterior', 'faturas anteriores')} no mesmo ponto.</>}
          </p>
          {open && <JaPaguei card={card} invoice={open} accounts={accounts} />}
          {closed.length > 0 && <FaturasFechadas card={card} closed={closed} accounts={accounts} />}
          {columns.length > 1 && (
            <ColumnChart columns={columns} caption={`Faturas do cartão ${card.nickname} por mês`}
              average={s.fullAverage !== null ? { cents: s.fullAverage, label: `Média das ${s.vs.periods || 3} faturas anteriores` } : null} height={130} />
          )}
          <Link to={`/planejar?aba=parcelas&cartao=${card.id}`} className="text-sm font-semibold text-brand underline-offset-2 hover:underline">
            Parcelas e faturas<span className="sr-only"> do cartão {card.nickname}</span>
          </Link>
        </div>
  )
}

/** Faturas fechadas sem pagamento: uma caixa só, com a lista escondida até a pessoa abrir. */
function FaturasFechadas({ card, closed, accounts }: { card: CardRow; closed: Invoice[]; accounts: AccountRow[] }) {
  const [open, setOpen] = useState(false)
  const id = `fechadas-${card.id}`
  const total = closed.reduce((s, i) => s + i.total - i.paid, 0)
  const only = closed.length === 1 ? closed[0] : undefined
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-warn-bg px-3 py-2 text-sm text-ink">
      <p className="flex items-center gap-2"><Icon name="risk" size={18} className="text-warn" />
        {only ? (
          <span><strong>Fatura fechada a pagar:</strong> <Money cents={total} /> · vence {formatDateBR(only.due)}</span>
        ) : (
          <span><strong>{closed.length} faturas fechadas a pagar:</strong> <Money cents={total} /> · a mais antiga venceu {formatDateBR(closed[0]?.due ?? '')}</span>
        )}
      </p>
      {only ? <JaPaguei card={card} invoice={only} accounts={accounts} /> : (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}
              className="inline-flex min-h-11 items-center rounded-full bg-card px-4 text-sm font-semibold">
              {open ? 'Esconder as faturas' : 'Ver as faturas'}
            </button>
            <PagarTodas card={card} invoices={closed} accounts={accounts} />
          </div>
          {open && (
            <ul id={id} className="flex flex-col divide-y divide-line">
              {closed.map((i) => (
                <li key={i.month} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>Vence {formatDateBR(i.due)}: <Money cents={i.total - i.paid} className="font-semibold" /></span>
                  <JaPaguei card={card} invoice={i} accounts={accounts} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

// ----------------------------------------------------------------------------
// Fluxo do mês: dinheiro que entrou e saiu das contas, saldo projetado e gastos da Casa
// ----------------------------------------------------------------------------
type Flow = ReturnType<typeof monthSeries>
export function FluxoMes({ meId, at, isCurrent, flow, incomeVs, spendingVs, flowProjected, flowVs }: {
  meId: string; at: string; isCurrent: boolean; flow: { income: Cents; spending: Cents }
  incomeVs: Flow; spendingVs: Flow; flowProjected: Cents; flowVs: VsAverage
}) {
  const { prefs } = usePrefs()
  const window = prefs.averageWindow
  const house = useCostEntries(meId, 'house')
  const houseVs = useMemo(() => monthSeries(costUpTo(house.entries, meId), at, house.dataMonths, window, window), [house.entries, house.dataMonths, meId, at, window])
  const month = monthOf(at)
  const day = Number(at.slice(8, 10))
  const end = cutoffDate(month, 31)
  const tile = (label: string, icon: 'up' | 'down', cents: Cents, vs: VsAverage, goodWhen: 'up' | 'down', tone: string) => (
    <li>
      <Link to={`/lancamentos?origem=conta&mes=${month}`} className="flex h-full min-w-0 flex-col gap-1 rounded-2xl bg-card2 p-3 transition hover:brightness-105 active:scale-[.99]">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-muted"><Icon name={icon} size={16} className={tone} />{label}</span>
        <Money cents={cents} size="md" className={tone} />
        <Delta vs={vs} goodWhen={goodWhen} compact />
        {vs.average !== null && <span className="text-xs text-muted">média: <Money cents={vs.average} /></span>}
      </Link>
    </li>
  )
  return (
    <Card aria-labelledby="resumo-mes" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="resumo-mes" className="text-lg font-bold">Fluxo de {monthLabel(month).toLowerCase()}</h2>
        <span className="text-xs text-muted">dinheiro que entrou e saiu das contas{isCurrent ? `, até o dia ${day}` : ''}</span>
      </div>
      <ul className="grid grid-cols-2 gap-3">
        {tile('Entradas', 'up', flow.income, incomeVs.vs, 'up', 'text-ok')}
        {tile('Saídas', 'down', flow.spending, spendingVs.vs, 'down', 'text-bad')}
      </ul>
      <div className="flex flex-col gap-1 border-t border-line pt-3">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span>{isCurrent ? `Saldo projetado até ${ddmm(end)}:` : 'Resultado do mês:'}</span>
          <Money cents={flowProjected} className={`font-bold ${flowProjected < 0 ? 'text-bad' : 'text-ok'}`} />
        </p>
        <p><Delta vs={flowVs} goodWhen="up" compact /></p>
        {isCurrent && <p className="text-xs text-muted">Até hoje: <Money cents={flow.income - flow.spending} />. A projeção soma as entradas previstas e tira as contas e faturas que ainda vencem no mês.</p>}
      </div>
      {!house.loading && (
        <Link to={`/casa?mes=${month}`} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
          <span>Gastos da Casa: <Money cents={houseVs.vs.current} className="font-semibold" /></span>
          <Delta vs={houseVs.vs} goodWhen="down" compact />
        </Link>
      )}
    </Card>
  )
}
