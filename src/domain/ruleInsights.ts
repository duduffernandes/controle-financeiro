// Ajustes › Regras de importação e Seus dados: sugestões de regra, sobrepostas, sem uso, lembrete de cópia
// e a checagem de "mover subcategoria". Tudo calculado no aparelho, sem gravar nada.
import { applyRules, type CategoryRule } from '../import/classify'
import { todayInSaoPaulo, type IsoDate } from '../lib/dates'
import { merchantKey } from './suggest'

type Scope = 'personal' | 'household'
export interface SuggestTx { description: string; kind: string; categoryId: string | null; scope: Scope }
export interface RuleSuggestion { pattern: string; categoryId: string; scope: Scope; count: number }

const days = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

/**
 * Lojas que a pessoa sempre põe na mesma categoria (≥ 3 vezes, ≥ 80% das vezes) e que nenhuma regra pega.
 * `ignored` = padrões que a pessoa mandou ignorar para sempre.
 */
export function suggestRules(txs: readonly SuggestTx[], rules: readonly CategoryRule[], ignored: ReadonlySet<string>): RuleSuggestion[] {
  const byKey = new Map<string, SuggestTx[]>()
  for (const t of txs) {
    if (!t.categoryId || (t.kind !== 'expense' && t.kind !== 'refund' && t.kind !== 'income')) continue
    const key = merchantKey(t.description)
    if (!key || ignored.has(key) || applyRules(t.description, [...rules]) !== null) continue
    byKey.set(key, [...(byKey.get(key) ?? []), t])
  }
  const out: RuleSuggestion[] = []
  for (const [pattern, list] of byKey) {
    const counts = new Map<string, number>()
    for (const t of list) counts.set(t.categoryId ?? '', (counts.get(t.categoryId ?? '') ?? 0) + 1)
    const [categoryId, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
    if (count < 3 || count / list.length < 0.8) continue
    const top = list.filter((t) => t.categoryId === categoryId)
    const house = top.filter((t) => t.scope === 'household').length
    out.push({ pattern, categoryId, scope: house > top.length / 2 ? 'household' : 'personal', count })
  }
  return out.sort((a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern))
}

interface RuleRef { id: string; pattern: string; category_id: string | null }
/** Regras em que o texto de uma começa com o da outra ("posto" e "posto exemplo"). */
export function overlappingRules<R extends RuleRef>(rules: readonly R[]): { short: R; long: R; sameCategory: boolean }[] {
  const out: { short: R; long: R; sameCategory: boolean }[] = []
  for (const s of rules) for (const l of rules) {
    if (s.id !== l.id && l.pattern.startsWith(`${s.pattern} `)) out.push({ short: s, long: l, sameCategory: s.category_id === l.category_id })
  }
  return out.sort((a, b) => a.short.pattern.localeCompare(b.short.pattern) || a.long.pattern.localeCompare(b.long.pattern))
}

/** Regras sem nenhum uso há `months` meses (nunca usadas contam pela data de criação). Mais antigas primeiro. */
export function unusedRules<R extends { last_used_at: string | null; created_at: string }>(rules: readonly R[], today: IsoDate, months = 6): R[] {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  const t = new Date(Date.UTC(y, m - 1 - months, 1))
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()
  const cutoff = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
  const ref = (r: R) => todayInSaoPaulo(new Date(r.last_used_at ?? r.created_at))
  return rules.filter((r) => ref(r) < cutoff).sort((a, b) => ref(a).localeCompare(ref(b)))
}

/** Lembrete de cópia: 30 dias ou mais desde a última (ou nunca baixou). */
export function backupReminder(lastIso: string | null, today: IsoDate): { days: number | null } | null {
  if (!lastIso) return { days: null }
  const n = days(todayInSaoPaulo(new Date(lastIso)), today)
  return n >= 30 ? { days: n } : null
}

/** Quantas linhas cada regra pegou (para contar o uso ao importar). */
export function ruleUses(descriptions: readonly string[], rules: readonly CategoryRule[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const d of descriptions) {
    const r = applyRules(d, [...rules])
    if (r) out.set(r.pattern, (out.get(r.pattern) ?? 0) + 1)
  }
  return out
}

interface CatRef { id: string; name: string; kind: string; parent_id: string | null; archived: boolean }
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
/** Por que a subcategoria não pode ir para o grupo (ou null se pode). Muda só o grupo: lançamentos, regras e orçamento seguem o id. */
export function moveProblem(subId: string, targetId: string, cats: readonly CatRef[]): string | null {
  const sub = cats.find((c) => c.id === subId)
  const target = cats.find((c) => c.id === targetId)
  if (!sub || !target || target.parent_id !== null) return 'Escolha um grupo.'
  if (target.kind !== sub.kind) return 'Só dá para mover para um grupo do mesmo tipo (gasto ou receita).'
  if (sub.parent_id === target.id) return 'A subcategoria já está nesse grupo.'
  const twin = cats.find((c) => c.parent_id === target.id && c.id !== sub.id && norm(c.name) === norm(sub.name))
  if (twin) return `${target.name} já tem uma subcategoria “${twin.name}”.`
  return null
}
