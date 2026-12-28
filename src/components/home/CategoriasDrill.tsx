import { useState } from 'react'
import { Link } from 'react-router'
import type { Driver } from '../../domain/average'
import { buildTree, rollupDrivers, type CatLite } from '../../domain/categoryTree'
import type { IndicatorKind } from '../../domain/indicators'
import { CategoryDot } from '../CategoryIcon'
import { Money } from '../Money'
import { Card, Pill } from '../ui'

/** Selo de uma linha contra a média: ±5% = igual; gasto subir é ruim. */
function pillOf(d: Driver): { kind: IndicatorKind; text: string } | null {
  if (d.average <= 0) return d.current > 0 ? { kind: 'equal', text: 'novo' } : null
  const pct = Math.round((d.diff / d.average) * 100)
  if (Math.abs(pct) <= 5) return { kind: 'equal', text: `${pct > 0 ? '+' : ''}${pct}%` }
  return pct > 0 ? { kind: 'up_bad', text: `+${pct}%` } : { kind: 'down_good', text: `${pct}%` }
}

const SR = { up_bad: 'acima da média', down_good: 'abaixo da média', equal: 'perto da média' } as Record<string, string>

/** Um grupo (ou subcategoria) com ícone, nome, barra com a marca da média, valor e selo. */
function Row({ d, name, icon, color, max, open = false }: { d: Driver; name: string; icon: string; color: string; max: number; open?: boolean }) {
  const p = pillOf(d)
  return (
    <span className="grid min-h-12 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-left">
      <span className="row-span-2"><CategoryDot icon={icon} color={color} size={36} /></span>
      <span className="truncate text-sm font-semibold">{open && <span className="sr-only">Abrir </span>}{name}</span>
      <span className="flex items-center justify-end gap-2 whitespace-nowrap text-sm">
        <Money cents={d.current} className="font-bold" />
        {p && <Pill kind={p.kind}>{p.text}<span className="sr-only"> {SR[p.kind] ?? ''}</span></Pill>}
      </span>
      <span className="relative col-span-2 h-2.5 rounded-full bg-neutral-bg" aria-hidden="true">
        <span data-color={color} className="grow absolute inset-y-0 left-0 rounded-full bg-[var(--dot-fg)]" style={{ width: `${(Math.max(d.current, 0) / max) * 100}%` }} />
        {d.average > 0 && <span className="absolute -top-1 h-4.5 w-1 rounded-full bg-ink ring-2 ring-card" style={{ left: `calc(${(d.average / max) * 100}% - 2px)` }} />}
      </span>
    </span>
  )
}

/** Categorias contra a média: grupos com a média; tocar num grupo mostra as subcategorias. */
export function CategoriasDrill({ drivers, cats, linkOf, subtitle }: {
  drivers: Driver[]; cats: readonly CatLite[]; linkOf: (id: string | null) => string; subtitle: string
}) {
  const [open, setOpen] = useState<string | null>(null)
  const tree = buildTree(cats)
  const group = open ? tree.find((g) => g.id === open) : undefined
  const rows = rollupDrivers(drivers, cats, group ? group.id : null).filter((d) => d.current > 0 || d.average > 0)
  const max = Math.max(1, ...rows.map((r) => Math.max(r.current, r.average)))
  const info = (id: string | null) => {
    const c = cats.find((x) => x.id === id)
    const g = c?.parent_id ? cats.find((x) => x.id === c.parent_id) ?? c : c
    const name = !c ? 'Sem categoria' : group && c.id === group.id ? `${c.name} (geral)` : c.name
    return { name, icon: g?.icon ?? 'dots', color: g?.color ?? 'slate' }
  }

  return (
    <Card aria-labelledby="categorias-media" className="rise flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="categorias-media" className="text-lg font-bold">Categorias contra a média</h2>
        <span className="text-sm text-muted">{subtitle} · a marca escura é a média</span>
      </div>
      {group && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => setOpen(null)}
            className="inline-flex min-h-11 items-center gap-1 rounded-full bg-card2 px-4 text-sm font-semibold transition active:scale-[.97]">
            <span aria-hidden="true">←</span> Todos os grupos
          </button>
          <span className="flex items-center gap-2 font-bold"><CategoryDot icon={group.icon} color={group.color} size={28} />{group.name}</span>
        </div>
      )}
      {rows.length === 0 ? <p className="text-sm text-muted">Nenhum gasto neste mês ainda.</p> : (
        <ul className="flex flex-col gap-1">
          {rows.map((d) => {
            const i = info(d.categoryId)
            const canOpen = !group && d.categoryId !== null && tree.some((g) => g.id === d.categoryId && g.children.length > 0)
            return (
              <li key={d.categoryId ?? 'none'}>
                {canOpen ? (
                  <button type="button" onClick={() => setOpen(d.categoryId)}
                    className="w-full rounded-2xl px-2 py-1.5 transition hover:bg-card2 active:scale-[.99]">
                    <Row d={d} max={max} open {...i} />
                  </button>
                ) : (
                  <Link to={linkOf(d.categoryId)} className="block rounded-2xl px-2 py-1.5 hover:bg-card2">
                    <Row d={d} max={max} {...i} />
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
