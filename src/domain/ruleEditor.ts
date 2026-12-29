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
