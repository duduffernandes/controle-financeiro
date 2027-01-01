/** "A revisar": trocar o tipo de um lançamento importado (gasto → pagamento de fatura, transferência). Puro. */
import type { Cents } from '../lib/money'

interface Row { id: string; kind: string; account_id: string | null; card_id: string | null; amount_cents: Cents }
export type Reclassify = { to: 'card_payment'; cardId: string } | { to: 'transfer'; accountId: string }
  /** Entrada que era dinheiro de volta de uma compra: fica na categoria do gasto e desconta dele */
  | { to: 'refund'; categoryId: string }
  /** Entrada que era uma pessoa pagando o que devia (A receber) */
  | { to: 'settlement'; personId: string }

/**
 * O que mudar no lançamento, ou nulo se não combina: só lançamento da CONTA (o do cartão já é compra);
 * pagamento de fatura só a partir de um gasto; na transferência a saída vai para a outra conta e a entrada vem dela.
 */
export function reclassifyPatch(r: Row, op: Reclassify) {
  if (!r.account_id || r.card_id) return null
  const clear = { category_id: null, scope: 'personal' as const, needs_review: false, person_id: null, person_cents: null, invoice_due: null }
  if (op.to === 'refund') {
    if (r.kind !== 'income') return null
    return { kind: 'refund' as const, ...clear, category_id: op.categoryId }
  }
  if (op.to === 'settlement') {
    if (r.kind !== 'income') return null
    return { kind: 'settlement' as const, direction: 'in' as const, ...clear, person_id: op.personId }
  }
  if (op.to === 'card_payment') {
    if (r.kind !== 'expense') return null
    return { kind: 'card_payment' as const, card_id: op.cardId, ...clear }
  }
  if (op.accountId === r.account_id || (r.kind !== 'expense' && r.kind !== 'income')) return null
  return r.kind === 'expense'
    ? { kind: 'transfer' as const, account_id: r.account_id, transfer_account_id: op.accountId, ...clear }
    : { kind: 'transfer' as const, account_id: op.accountId, transfer_account_id: r.account_id, ...clear }
}

/** Cartão pelos 4 últimos dígitos que aparecem na descrição ("... 0000-4321"); só se um único cartão bater. */
export function cardFromDescription(description: string, cards: readonly { id: string; last4: string | null }[]): string | null {
  const found = cards.filter((c) => c.last4 && new RegExp(`(^|\\D)${c.last4}(\\D|$)`).test(description))
  return found.length === 1 ? (found[0]?.id ?? null) : null
}

export function valueSummary(values: readonly Cents[]): { min: Cents; max: Cents; avg: Cents } | null {
  if (values.length === 0) return null
  return { min: Math.min(...values), max: Math.max(...values), avg: Math.round(values.reduce((s, v) => s + v, 0) / values.length) }
}
