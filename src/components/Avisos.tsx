import { useMemo, useRef } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { toTx, useAccounts, useCards, useCategories, useCommentCounts, useHouseholdExpenses, useImportBatches, useTransactions } from '../data/finance'
import { useViewer } from '../data/viewer'
import { importReminders } from '../domain/importReminders'
import { installmentEndingsIn, txMonthFor } from '../domain/installmentView'
import { useAReceber } from './casa/useAReceber'
import { monthLabel, monthOf, shiftMonth } from '../lib/months'
import { useBudgetAlerts, useHomeMoney } from '../data/homeMoney'
import { labelOf } from '../domain/categoryTree'
import { useIncomeOutlook } from '../data/incomeOutlook'
import { buildNotices, seenKey, visibleNotices, type Notice } from '../domain/notices'
import { useHomePrefs } from '../data/homePrefs'
import { todayInSaoPaulo } from '../lib/dates'
import { Icon } from './icons'
import { Money } from './Money'

/** Cores e ícones por tom do aviso (perigo, risco, bom) */
export const NOTICE_BG = { danger: 'bg-bad-bg', risk: 'bg-warn-bg', good: 'bg-ok-bg' } as const
export const NOTICE_FG = { danger: 'text-bad', risk: 'text-warn', good: 'text-ok' } as const
export const NOTICE_ICON = { danger: 'danger', risk: 'risk', good: 'check' } as const

/**
 * Avisos calculados no aparelho com os dados que a pessoa já carrega, sem os tipos desligados em Ajustes.
 * `fresh` = ainda não vistos neste mês (clicar num aviso marca como visto).
 */
export function useNotices() {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : null
  const today = todayInSaoPaulo()
  const { money, loading } = useHomeMoney()
  const budgets = useBudgetAlerts(today)
  const txs = useTransactions(meId)
  const categories = useCategories()
  const accounts = useAccounts(meId)
  const cards = useCards(meId)
  const batches = useImportBatches(meId)
  const prefs = useHomePrefs()
  const household = useHouseholdExpenses()
  const comments = useCommentCounts()
  const { nameOf } = useViewer()
  // Contestações abertas nos gastos da casa que EU paguei
  const disputes = useMemo(() => (household.data ?? []).flatMap((e) => {
    const c = comments.data?.get(e.transaction_id)
    return e.paid_by === meId && c?.disputed && c.disputedBy && c.disputedBy !== meId
      ? [{ transactionId: e.transaction_id, description: e.description, by: nameOf(c.disputedBy) }] : []
  }), [household.data, comments.data, meId, nameOf])

  // Compras parceladas que terminam neste mês (mês da fatura, no cartão)
  const installmentEnd = useMemo(() => {
    const month = monthOf(today)
    const fn = txMonthFor((cards.data ?? []).map((c) => ({ id: c.id, closingDay: c.closing_day, dueDay: c.due_day })))
    const r = installmentEndingsIn((txs.data ?? []).map(toTx), fn, month)
    return { month, ...r, nextMonthName: monthLabel(shiftMonth(month, 1)).replace(/ de \d{4}$/, '').toLowerCase() }
  }, [txs.data, cards.data, today])

  // "A receber": do dia 1º ao 5, quem ainda deve algo do mês que fechou (o que pagou neste mês já abate)
  const ar = useAReceber(meId, monthOf(today))
  const receivable = useMemo(() => {
    const closed = shiftMonth(monthOf(today), -1)
    return {
      month: closed, day: Number(today.slice(8, 10)),
      monthName: monthLabel(closed).replace(/ de \d{4}$/, '').toLowerCase(),
      names: ar.list.filter((x) => x.m.previous - x.m.received > 0).map((x) => x.person.name),
    }
  }, [ar.list, today])

  const outlook = useIncomeOutlook(meId)
  const incomeNotice = useMemo(() => ({
    month: outlook.month, suggested: outlook.suggestions.length,
    stopped: outlook.stopped.map((r) => ({ id: r.id, description: r.description })),
  }), [outlook.month, outlook.suggestions.length, outlook.stopped])
  const notices = useMemo(() => buildNotices({
    installmentEnd,
    incomes: incomeNotice,
    receivable,
    upcoming: money.upcoming,
    budgets: budgets.map(({ b, st }) => ({
      id: b.id, name: `${labelOf(categories.data ?? [], b.category_id)}${b.scope === 'household' ? ' (Casa)' : ''}`,
      level: st.level, pct: st.pct,
    })),
    toReview: (txs.data ?? []).filter((t) => t.needs_review).length,
    closedInvoices: [],
    shortfall: money.shortfall,
    imports: importReminders({
      cards: (cards.data ?? []).map((c) => ({ id: c.id, nickname: c.nickname, closingDay: c.closing_day, archived: c.archived })),
      accounts: accounts.data ?? [],
      batches: (batches.data ?? []).map((b) => ({ cardId: b.card_id, accountId: b.account_id, createdAt: b.created_at, periodEnd: b.period_end })),
      today,
    }),
    disputes,
  }), [installmentEnd, incomeNotice, receivable, disputes, money.upcoming, budgets, txs.data, categories.data, money.shortfall, cards.data, accounts.data, batches.data, today])
  const v = visibleNotices(notices, prefs.muted, prefs.seen, today)
  return {
    ...v, loading: loading || prefs.loading,
    markSeen: (list: Notice[]) => prefs.markSeen(list.map((x) => seenKey(x, today))),
  }
}

/** Sino com a central de avisos. O número é o de avisos novos (não vistos neste mês). */
export function AvisosButton() {
  const dialog = useRef<HTMLDialogElement>(null)
  const { all: notices, fresh, loading, markSeen } = useNotices()
  const n = loading ? 0 : fresh.length
  const danger = fresh.some((x) => x.tone === 'danger')
  const close = () => dialog.current?.close()

  return (
    <>
      <button type="button" aria-label={`Avisos: ${n === 0 ? 'nenhum novo' : `${n} ${n === 1 ? 'novo' : 'novos'}`}`} aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-card text-ink transition hover:bg-card2 active:scale-[.95]">
        <Icon name="bell" size={20} />
        {n > 0 && (
          <span aria-hidden="true" className={`pop absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-bold text-white ${danger ? 'bg-bad' : 'bg-warn'}`}>{n}</span>
        )}
      </button>
      <dialog ref={dialog} aria-labelledby="avisos-titulo"
        onClick={(e) => { if (e.target === dialog.current) close() }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl bg-card p-5 text-ink shadow-xl backdrop:bg-ink/40">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="avisos-titulo" className="text-lg font-bold">Avisos</h2>
          <button type="button" onClick={close} aria-label="Fechar avisos"
            className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-card2"><Icon name="x" size={20} /></button>
        </div>
        {notices.length === 0 ? (
          <p className="flex items-center gap-2 py-4"><Icon name="check" size={22} className="text-ok" /> Tudo em dia.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {notices.map((x) => (
              <li key={x.key}>
                <Link to={x.href} onClick={() => { markSeen([x]); close() }}
                  className={`flex min-h-12 items-center gap-3 rounded-2xl px-3 py-2 font-semibold ${NOTICE_BG[x.tone]}`}>
                  <Icon name={NOTICE_ICON[x.tone]} size={20} className={`shrink-0 ${NOTICE_FG[x.tone]}`} />
                  <span className="flex-1">{x.title}{x.freed !== undefined && <> sobram <Money cents={x.freed} /> por mês</>}</span>
                  {!fresh.includes(x) && <span className="shrink-0 text-xs font-normal text-muted">Visto</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </dialog>
    </>
  )
}
