import { applyRules } from '../import/classify'
import { merchantKey } from './suggest'

/** O texto digitado vira o padrão guardado na regra (o mesmo formato que a importação usa). */
export function rulePattern(text: string): string {
  return merchantKey(text)
}

interface RuleTx { id: string; description: string; kind: string; categoryId: string | null }

/** Lançamentos que a regra pega (gasto, estorno e receita) e, deles, os que estão com outra categoria. */
export function ruleMatches<T extends RuleTx>(pattern: string, categoryId: string, txs: T[]): { all: T[]; toChange: T[] } {
  if (!pattern) return { all: [], toChange: [] }
  const rule = [{ pattern, categoryId, scope: null }]
  const all = txs.filter((t) => (t.kind === 'expense' || t.kind === 'refund' || t.kind === 'income') && applyRules(t.description, rule) !== null)
  return { all, toChange: all.filter((t) => t.categoryId !== categoryId) }
}

/**
 * "Mostrar com este nome" nos lançamentos que já existem: a descrição vira o nome; onde não havia a linha original
 * do arquivo, a descrição antiga fica guardada nela (nada se perde). Os que já têm o nome ficam de fora.
 */
export function renamePlan(rows: readonly { id: string; description: string; original_description: string | null }[], name: string) {
  const to = name.trim()
  if (!to) return { keepOriginal: [] as string[], saveOriginal: [] as { id: string; original: string }[] }
  const todo = rows.filter((r) => r.description !== to)
  return {
    keepOriginal: todo.filter((r) => r.original_description).map((r) => r.id),
    saveOriginal: todo.filter((r) => !r.original_description).map((r) => ({ id: r.id, original: r.description })),
  }
}
