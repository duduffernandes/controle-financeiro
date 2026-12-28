import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { merchantKey } from './suggest'
import type { Scope, Tx, TxKind } from './types'

export interface Shortcut {
  key: string
  description: string
  kind: Extract<TxKind, 'expense' | 'income'>
  categoryId: string | null
  accountId: string | null
  cardId: string | null
  scope: Scope
  lastAmountCents: Cents
  count: number
}

const DAYS = 120

/**
 * Os lançamentos que a pessoa mais repete (gastos e receitas dos últimos 120 dias, 2 vezes ou mais):
 * mesmo lugar, tipo, categoria, conta/cartão e Pessoal/Casa. Valor e nome do mais recente.
 */
export function topShortcuts(txs: readonly Tx[], today: IsoDate, n = 5): Shortcut[] {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - DAYS * 86_400_000).toISOString().slice(0, 10)
  const groups = new Map<string, { last: Tx; count: number }>()
  for (const t of txs) {
    if ((t.kind !== 'expense' && t.kind !== 'income') || t.date < since || t.date > today) continue
    const m = merchantKey(t.description)
    if (!m) continue
    const key = [m, t.kind, t.categoryId ?? '', t.cardId ? `c:${t.cardId}` : `a:${t.accountId ?? ''}`, t.scope].join('|')
    const g = groups.get(key)
    if (!g) groups.set(key, { last: t, count: 1 })
    else groups.set(key, { last: t.date >= g.last.date ? t : g.last, count: g.count + 1 })
  }
  return [...groups.entries()]
    .filter(([, g]) => g.count >= 2)
    .sort(([, a], [, b]) => b.count - a.count || b.last.date.localeCompare(a.last.date))
    .slice(0, n)
    .map(([key, { last, count }]) => ({
      key, description: last.description, kind: last.kind as Shortcut['kind'], categoryId: last.categoryId,
      accountId: last.cardId ? null : last.accountId, cardId: last.cardId, scope: last.scope, lastAmountCents: last.amountCents, count,
    }))
}
