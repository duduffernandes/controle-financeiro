import { useState } from 'react'
import { Link } from 'react-router'
import type { BudgetRow, Category } from '../../data/finance'
import { budgetKeys, buildTree } from '../../domain/categoryTree'
import { CategoryDot } from '../CategoryIcon'
import { Money } from '../Money'
import type { Cents } from '../../lib/money'

/** Aba Categorias de Lançamentos: grupos com o total do mês e o orçamento; tocar abre as subcategorias. */
export function CategoriasDoMes({ spentByCat, personalByCat, categories, budgets, linkOf }: {
  spentByCat: Map<string | null, Cents>; personalByCat: Map<string | null, Cents>; categories: Category[]; budgets: BudgetRow[]; linkOf: (groupId: string) => string
}) {
  const [open, setOpen] = useState<string | null>(null)
  const tree = buildTree(categories.filter((c) => c.kind === 'expense'))
  const totalOf = (id: string, from: Map<string | null, Cents> = spentByCat) => {
    let s = 0
    for (const [cat, v] of from) if (cat !== null && budgetKeys(categories, cat).includes(id)) s += v
    return s
  }
  const groups = tree.map((g) => ({ g, total: totalOf(g.id), personal: totalOf(g.id, personalByCat), budget: budgets.find((b) => b.category_id === g.id)?.limit_cents ?? null }))
    .filter((x) => x.total !== 0 || x.budget !== null)
    .sort((a, b) => b.total - a.total)
  const none = spentByCat.get(null) ?? 0
  const group = open ? tree.find((g) => g.id === open) : undefined

  const bar = (spent: number, limit: number) => {
    const pct = limit > 0 ? (spent / limit) * 100 : 0
    const tone = pct >= 100 ? 'bg-bad' : pct >= 80 ? 'bg-warn' : 'bg-ok'
    return <span className="block h-2 overflow-hidden rounded-full bg-neutral-bg" aria-hidden="true"><span className={`grow block h-full rounded-full ${tone}`} style={{ width: `${Math.min(pct, 100)}%` }} /></span>
  }

  if (group) {
    const rows = [{ id: group.id, name: `${group.name} (geral)` }, ...group.children.map((c) => ({ id: c.id, name: c.name }))]
      .map((r) => ({ ...r, total: spentByCat.get(r.id) ?? 0 })).filter((r) => r.total !== 0)
    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setOpen(null)} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-card px-4 text-sm font-semibold shadow-sm">
            <span aria-hidden="true">←</span> Todos os grupos
          </button>
          <Link to={linkOf(group.id)} className="text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver lançamentos de {group.name}</Link>
        </div>
        <h2 className="flex items-center gap-2 text-lg font-bold"><CategoryDot icon={group.icon} color={group.color} size={32} />{group.name} · <Money cents={totalOf(group.id)} /></h2>
        <ul className="divide-y divide-line rounded-3xl bg-card shadow-[var(--shadow-soft)]">
          {rows.map((r) => (
            <li key={r.id} className="flex min-h-12 items-center justify-between gap-2 px-4 py-2">
              <span className="font-medium">{r.name}</span><Money cents={r.total} className="font-bold" />
            </li>
          ))}
        </ul>
      </div>
    )
  }

  if (groups.length === 0 && none === 0) return <p className="text-muted">Nenhum gasto neste mês.</p>
  return (
    <ul className="flex flex-col gap-2">
      {groups.map(({ g, total, personal, budget }) => (
        <li key={g.id}>
          <button type="button" onClick={() => setOpen(g.id)}
            className="rise flex w-full items-center gap-3 rounded-3xl bg-card p-3 text-left shadow-[var(--shadow-soft)] transition hover:bg-card2 active:scale-[.99]">
            <CategoryDot icon={g.icon} color={g.color} size={40} />
            <span className="flex min-w-0 grow flex-col gap-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate font-semibold"><span className="sr-only">Abrir </span>{g.name}</span>
                <Money cents={total} className="whitespace-nowrap text-sm font-bold" />
              </span>
              {budget !== null && <>
                {bar(personal, budget)}
                <span className="text-xs text-muted">Orçamento pessoal: <Money cents={personal} /> de <Money cents={budget} /></span>
              </>}
            </span>
          </button>
        </li>
      ))}
      {none !== 0 && (
        <li className="flex items-center justify-between gap-2 rounded-3xl bg-card p-3 px-4 shadow-[var(--shadow-soft)]">
          <span className="font-semibold">Sem categoria</span><Money cents={none} className="font-bold" />
        </li>
      )}
    </ul>
  )
}
