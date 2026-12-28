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

/** A busca da lista de lançamentos: pelo nome e, se for um valor, também pelo valor. */
export function matchesQuery(t: { description: string; amountCents: Cents }, q: string): boolean {
  const query = q.trim()
  if (!query) return true
  const key = merchantKey(query)
  const byText = (key !== '' && merchantKey(t.description).includes(key)) || t.description.toLowerCase().includes(query.toLowerCase())
  if (byText) return true
  const amount = parseAmountQuery(query)
  if (!amount) return false
  return amount.exact ? t.amountCents === amount.cents : t.amountCents >= amount.cents && t.amountCents < amount.cents + 100
}
