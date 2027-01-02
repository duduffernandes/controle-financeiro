import { useMemo } from 'react'
import { useAccounts, useCards, useImportBatches, useTransactions, toTx } from '../../data/finance'
import { lastImportOf, perMonthCount, staleImportDays } from '../../domain/accountsView'
import { cardOverview } from '../../domain/cardView'
import { importReminders } from '../../domain/importReminders'
import { currentBalance } from '../../domain/rules'
import { todayInSaoPaulo } from '../../lib/dates'

/** Dados das 3 abas de Contas e cartões, de UMA pessoa (eu, ou quem me liberou leitura). */
export function useContas(ownerId: string | null) {
  const accounts = useAccounts(ownerId)
  const cards = useCards(ownerId)
  const txs = useTransactions(ownerId)
  const batches = useImportBatches(ownerId)
  const today = todayInSaoPaulo()

  const data = useMemo(() => {
    const all = (txs.data ?? []).map(toTx)
    const list = batches.data ?? []
    const accs = (accounts.data ?? []).map((a) => {
      const lite = { id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }
      const last = lastImportOf(list, { accountId: a.id })
      return {
        row: a, lite, balance: currentBalance(lite, all), last,
        stale: a.type === 'checking' || a.type === 'cash' ? staleImportDays(last?.created_at ?? null, today) : null,
        perMonth: perMonthCount(all, { accountId: a.id }, today),
        count: all.filter((t) => t.accountId === a.id).length,
      }
    })
    const crds = (cards.data ?? []).map((c) => ({
      row: c,
      o: cardOverview(all, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day, limitCents: c.credit_limit_cents }, today),
      last: lastImportOf(list, { cardId: c.id }),
      count: all.filter((t) => t.cardId === c.id).length,
    }))
    // "Em dia" × "Importar…": o mesmo lembrete da tela Importar
    const reminders = importReminders({
      cards: crds.map((c) => ({ id: c.row.id, nickname: c.row.nickname, closingDay: c.row.closing_day, archived: c.row.archived })),
      accounts: accs.map((a) => a.row),
      batches: list.map((b) => ({ cardId: b.card_id, accountId: b.account_id, createdAt: b.created_at, periodEnd: b.period_end })),
      today,
    })
    const due = new Set(reminders.map((r) => r.key.split('|')[0]))
    const behind = (kind: 'card' | 'account', id: string) => due.has(`import:${kind}:${id}`)
    return {
      all, batches: list, today, behind,
      accounts: accs.filter((a) => !a.row.archived), cards: crds.filter((c) => !c.row.archived),
      archived: [...accs.filter((a) => a.row.archived).map((a) => ({ kind: 'account' as const, id: a.row.id, name: a.row.nickname, institution: a.row.institution, count: a.count, row: a.row })),
        ...crds.filter((c) => c.row.archived).map((c) => ({ kind: 'card' as const, id: c.row.id, name: `${c.row.nickname}${c.row.last4 ? ` •••${c.row.last4}` : ''}`, institution: c.row.institution, count: c.count, row: c.row }))],
    }
  }, [accounts.data, cards.data, txs.data, batches.data, today])

  return { ...data, loading: accounts.isPending || cards.isPending || txs.isPending, rawAccounts: accounts.data ?? [] }
}

export type ContasData = ReturnType<typeof useContas>
