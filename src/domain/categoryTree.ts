/** Categorias em dois níveis: grupo › subcategoria. Funções puras. */
import type { Driver } from './average'

export interface CatLite {
  id: string
  name: string
  kind: 'expense' | 'income'
  parent_id: string | null
  icon: string
  color: string
  archived: boolean
  sort_order: number
}

export interface CatNode {
  id: string
  name: string
  kind: 'expense' | 'income'
  icon: string
  color: string
  archived: boolean
  parentId: string | null
  children: CatNode[]
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'pt-BR')

export function buildTree(cats: readonly CatLite[]): CatNode[] {
  const node = (c: CatLite): CatNode => ({
    id: c.id, name: c.name, kind: c.kind, icon: c.icon, color: c.color, archived: c.archived, parentId: c.parent_id, children: [],
  })
  const groups = cats.filter((c) => c.parent_id === null)
    .sort((a, b) => a.sort_order - b.sort_order || byName(a, b))
    .map(node)
  const index = new Map(groups.map((g) => [g.id, g]))
  for (const c of [...cats].sort(byName)) {
    if (c.parent_id !== null) index.get(c.parent_id)?.children.push(node(c))
  }
  return groups
}

/** Id do grupo de uma categoria (o próprio id, se já for grupo). */
export function groupIdOf(cats: readonly CatLite[], id: string | null): string | null {
  if (id === null) return null
  const c = cats.find((x) => x.id === id)
  if (!c) return id
  return c.parent_id ?? c.id
}

/** Chaves em que um gasto entra na soma por categoria: a própria e, se for subcategoria, o grupo. */
export function budgetKeys(cats: readonly CatLite[], id: string | null): string[] {
  if (id === null) return ['none']
  const g = groupIdOf(cats, id)
  return g !== null && g !== id ? [id, g] : [id]
}

/**
 * Nome para mostrar: "Grupo › Subcategoria", só "Grupo", ou "Sem categoria".
 * Dentro de um grupo aberto (`insideGroup`), o próprio grupo aparece como "<Grupo> (geral)".
 */
export function labelOf(cats: readonly CatLite[], id: string | null, insideGroup?: string | null): string {
  if (id === null) return 'Sem categoria'
  const c = cats.find((x) => x.id === id)
  if (!c) return 'Categoria removida'
  if (c.parent_id === null) return insideGroup === c.id ? `${c.name} (geral)` : c.name
  const p = cats.find((x) => x.id === c.parent_id)
  return p ? `${p.name} › ${c.name}` : c.name
}

/**
 * Soma comparações por grupo (`groupId` nulo) ou mostra as filhas de um grupo, incluindo a linha
 * "(geral)" com o que foi lançado direto no grupo. Ordenado pelo valor atual, do maior ao menor.
 */
export function rollupDrivers(drivers: readonly Driver[], cats: readonly CatLite[], groupId: string | null): Driver[] {
  const acc = new Map<string | null, Driver>()
  const add = (key: string | null, d: Driver) => {
    const cur = acc.get(key) ?? { categoryId: key, current: 0, average: 0, diff: 0 }
    cur.current += d.current
    cur.average += d.average
    cur.diff = cur.current - cur.average
    acc.set(key, cur)
  }
  for (const d of drivers) {
    const g = groupIdOf(cats, d.categoryId)
    if (groupId === null) add(g, d)
    else if (g === groupId) add(d.categoryId, d)
  }
  return [...acc.values()].filter((d) => d.current !== 0 || d.average !== 0).sort((a, b) => b.current - a.current)
}

/** Chaves de cor dos grupos (as cores ficam em index.css, claro e escuro). */
export const COLOR_KEYS = ['blue', 'green', 'orange', 'purple', 'cyan', 'pink', 'red', 'amber', 'teal', 'indigo', 'slate', 'lime'] as const
export const CATEGORY_ICONS = ['house', 'cart', 'utensils', 'car', 'heart', 'sparkles', 'bag', 'plane', 'tv', 'book', 'paw',
  'percent', 'receipt', 'gift', 'dots', 'briefcase', 'trendingUp', 'wallet'] as const
