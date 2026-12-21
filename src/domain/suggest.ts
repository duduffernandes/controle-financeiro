import type { Tx } from './types'

/** Normaliza descrição para comparar estabelecimentos ("Padaria São João 123" -> "padaria sao joao"). */
export function merchantKey(description: string): string {
  return description
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\d+\/\d+/g, ' ') // "3/10"
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .join(' ')
}

function mostFrequent<T>(values: T[]): T | null {
  const counts = new Map<T, number>()
  let best: T | null = null
  let bestCount = 0
  for (const v of values) {
    const c = (counts.get(v) ?? 0) + 1
    counts.set(v, c)
    if (c > bestCount) {
      best = v
      bestCount = c
    }
  }
  return best
}

export interface Suggestion {
  categoryId: string | null
  /** "account:<id>" ou "card:<id>" */
  source: string | null
  scope: Tx['scope'] | null
}

/** Sugere categoria, conta/cartão e Pessoal/Casa pelo histórico (mais recentes primeiro). */
export function suggestFromHistory(history: Tx[], description: string, kind: Tx['kind']): Suggestion {
  const sameKind = history.filter((t) => t.kind === kind)
  const key = merchantKey(description)
  const sameMerchant = key ? sameKind.filter((t) => merchantKey(t.description) === key) : []
  const pool = sameMerchant.length > 0 ? sameMerchant : sameKind
  const recent = pool.slice(0, 30)
  return {
    categoryId: sameMerchant.length > 0 || description === '' ? mostFrequent(recent.map((t) => t.categoryId)) : null,
    source: mostFrequent(recent.map((t) => (t.cardId ? `card:${t.cardId}` : t.accountId ? `account:${t.accountId}` : null))),
    scope: sameMerchant.length > 0 ? mostFrequent(recent.map((t) => t.scope)) : null,
  }
}
