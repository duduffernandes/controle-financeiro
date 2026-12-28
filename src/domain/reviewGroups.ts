/** "A revisar" em lote: lançamentos agrupados pelo estabelecimento, com a categoria sugerida. Pura. */
import type { Cents } from '../lib/money'
import { merchantKey } from './suggest'
import type { TxKind } from './types'

export interface ReviewGroup {
  /** Estabelecimento normalizado (vira o padrão da regra "fazer sempre assim") */
  key: string
  /** Descrição para mostrar (a do primeiro lançamento do grupo) */
  label: string
  ids: string[]
  total: Cents
  kind: 'expense' | 'income'
  /** Categoria sugerida (id) ou nada */
  suggestion: string | null
}

/** Gasto e estorno andam juntos; receita à parte; transferências, faturas e acertos não entram. */
export function groupForReview(
  rows: { id: string; description: string; kind: TxKind; amountCents: Cents }[],
  suggest: (description: string, kind: 'expense' | 'income') => string | null,
): ReviewGroup[] {
  const groups = new Map<string, ReviewGroup>()
  for (const r of rows) {
    const kind = r.kind === 'expense' || r.kind === 'refund' ? 'expense' : r.kind === 'income' ? 'income' : null
    if (!kind) continue
    // Letra solta NO FIM não separa ("AMAZON BR *A" e "*B" → "amazon br"); a regra vale para os dois porque applyRules
    // aceita o padrão como começo do nome. No meio ("posto e cia") ela fica, senão a regra não reconheceria o nome.
    const words = merchantKey(r.description).split(' ').filter(Boolean)
    while (words.length > 1 && (words[words.length - 1]?.length ?? 0) <= 1) words.pop()
    const key = words.join(' ') || r.description.trim().toLowerCase()
    const id = `${kind}|${key}`
    const g = groups.get(id)
    if (g) {
      g.ids.push(r.id)
      g.total += r.amountCents
    } else groups.set(id, { key, label: r.description, ids: [r.id], total: r.amountCents, kind, suggestion: null })
  }
  const list = [...groups.values()]
  for (const g of list) g.suggestion = suggest(g.label, g.kind)
  return list.sort((a, b) => b.ids.length - a.ids.length || b.total - a.total || a.key.localeCompare(b.key))
}
