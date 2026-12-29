import type { Cents } from '../lib/money'
import { merchantKey } from './suggest'

/**
 * Valor digitado na busca: "150" (inteiro: acha de R$ 150,00 a R$ 150,99), "150,90", "R$ 1.234,56" (exato).
 * Texto que não é valor → null.
 */
export function parseAmountQuery(q: string): { cents: Cents; exact: boolean } | null {
  const s = q.trim().replace(/^R\$\s*/i, '')
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(s)
  if (!m) return null
  const reais = Number((m[1] ?? '').replace(/\./g, ''))
  if (m[2] === undefined) return { cents: reais * 100, exact: false }
  return { cents: reais * 100 + Number(m[2].padEnd(2, '0')), exact: true }
}

/** Minúsculas e sem acento, para comparar o que a pessoa digitou. */
export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export interface Searchable {
  description: string
  /** Detalhamento escrito pela pessoa (campo `notes`) */
  detail?: string | null
  amountCents: Cents
  /** "Grupo › Subcategoria" (labelOf) */
  categoryLabel?: string | null
  /** Gasto, estorno ou receita sem categoria */
  uncategorized?: boolean
  /** Nome do cartão ou da conta */
  sourceName?: string
  /** "Gasto", "Transferência", "Pagamento de fatura"... */
  kindLabel?: string
  household?: boolean
}

/**
 * A busca da lista de lançamentos: descrição, categoria (o grupo acha as subcategorias, pelo rótulo
 * "Grupo › Sub"), "sem categoria", cartão ou conta, tipo, "casa" e, se for um valor, também o valor.
 */
export function matchesQuery(t: Searchable, q: string): boolean {
  const query = normalizeText(q)
  if (!query) return true
  if (query === 'sem categoria') return t.uncategorized === true
  if (query === 'casa' && t.household) return true
  const key = merchantKey(query)
  if (key !== '' && merchantKey(t.description).includes(key)) return true
  for (const field of [t.description, t.detail, t.categoryLabel, t.sourceName, t.kindLabel]) {
    if (field && normalizeText(field).includes(query)) return true
  }
  const amount = parseAmountQuery(q)
  if (!amount) return false
  return amount.exact ? t.amountCents === amount.cents : t.amountCents >= amount.cents && t.amountCents < amount.cents + 100
}
