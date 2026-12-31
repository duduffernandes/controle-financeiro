import { useMemo, useRef } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useAccounts, useCards, useCategories, useCommentCounts, useHouseholdExpenses, useImportBatches, useTransactions } from '../data/finance'
import { useViewer } from '../data/viewer'
import { importReminders } from '../domain/importReminders'
import { useBudgetAlerts, useHomeMoney } from '../data/homeMoney'
import { labelOf } from '../domain/categoryTree'
import { buildNotices, seenKey, visibleNotices, type Notice } from '../domain/notices'
import { useHomePrefs } from '../data/homePrefs'
import { todayInSaoPaulo } from '../lib/dates'
import { Icon } from './icons'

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

  const notices = useMemo(() => buildNotices({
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
  }), [disputes, money.upcoming, budgets, txs.data, categories.data, money.shortfall, cards.data, accounts.data, batches.data, today])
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
                  className={`flex min-h-12 items-center gap-3 rounded-2xl px-3 py-2 font-semibold ${x.tone === 'danger' ? 'bg-bad-bg' : 'bg-warn-bg'}`}>
                  <Icon name={x.tone === 'danger' ? 'danger' : 'risk'} size={20} className={`shrink-0 ${x.tone === 'danger' ? 'text-bad' : 'text-warn'}`} />
                  <span className="grow">{x.title}</span>
                  {!fresh.includes(x) && <span className="shrink-0 text-xs font-normal text-muted">visto</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </dialog>
    </>
  )
}
