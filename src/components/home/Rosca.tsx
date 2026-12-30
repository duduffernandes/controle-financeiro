import { useState } from 'react'
import type { Driver } from '../../domain/average'
import { buildTree, rollupDrivers, type CatLite } from '../../domain/categoryTree'
import { formatCents } from '../../lib/money'
import { usePrefs } from '../../lib/PrefsContext'
import { CategoryDot } from '../CategoryIcon'
import { Money } from '../Money'
import { Card } from '../ui'

// Dentro de um grupo todas as fatias têm a cor do grupo; a intensidade e o número na legenda as separam.
const SHADES = [1, 0.72, 0.5, 0.34, 0.22]

function arc(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const
  const [x0, y0] = p(a0)
  const [x1, y1] = p(a1)
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

/** Pra onde foi o dinheiro: rosca por grupo; tocar num grupo (na legenda) mostra as subcategorias. */
export function Rosca({ drivers, cats, subtitle }: { drivers: Driver[]; cats: readonly CatLite[]; subtitle: string }) {
  const { prefs } = usePrefs()
  const [open, setOpen] = useState<string | null>(null)
  const tree = buildTree(cats)
  const group = open ? tree.find((g) => g.id === open) : undefined
  const items = rollupDrivers(drivers, cats, group ? group.id : null).filter((d) => d.current > 0)
  const total = items.reduce((s, d) => s + d.current, 0)
  const info = (id: string | null, i: number) => {
    const c = cats.find((x) => x.id === id)
    const g = c?.parent_id ? cats.find((x) => x.id === c.parent_id) ?? c : c
    const name = !c ? 'Sem categoria' : group && c.id === group.id ? `${c.name} (geral)` : c.name
    return { name, icon: g?.icon ?? 'dots', color: g?.color ?? 'slate', shade: group ? SHADES[Math.min(i, SHADES.length - 1)] ?? 1 : 1 }
  }

  // Fatias: começam no topo, sentido horário. Espaço de 2px entre elas (traço da cor do cartão).
  const R = 70, W = 26
  const turn = (cents: number) => (cents / Math.max(total, 1)) * Math.PI * 2
  const starts = items.map((_, i) => -Math.PI / 2 + items.slice(0, i).reduce((s, d) => s + turn(d.current), 0))
  const slices = items.map((d, i) => ({ d, i, a0: starts[i] ?? 0, a1: (starts[i] ?? 0) + turn(d.current), ...info(d.categoryId, i) }))

  return (
    <Card aria-labelledby="rosca-titulo" className="rise flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="rosca-titulo" className="text-lg font-bold">Pra onde foi o dinheiro</h2>
        <span className="text-sm text-muted">{subtitle}</span>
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
      {items.length === 0 ? <p className="text-sm text-muted">Nenhum gasto neste mês ainda.</p> : (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <svg viewBox="0 0 180 180" className="h-44 w-44 shrink-0" aria-hidden="true">
            {slices.length === 1 ? (
              <circle cx="90" cy="90" r={R} fill="none" strokeWidth={W} data-color={slices[0]?.color} className="stroke-[var(--dot-fg)]" />
            ) : slices.map((s) => (
              <path key={s.d.categoryId ?? 'none'} d={arc(90, 90, R, s.a0, s.a1)} fill="none" strokeWidth={W}
                data-color={s.color} className="stroke-[var(--dot-fg)]" style={{ opacity: s.shade }}>
                <title>{`${s.i + 1}. ${s.name}: ${prefs.hideValues ? 'R$ •••' : formatCents(s.d.current)}`}</title>
              </path>
            ))}
            {slices.length > 1 && slices.map((s) => {
              // separador fino entre fatias, na cor do cartão
              const x = 90 + (R + W / 2 + 1) * Math.cos(s.a0), y = 90 + (R + W / 2 + 1) * Math.sin(s.a0)
              const xi = 90 + (R - W / 2 - 1) * Math.cos(s.a0), yi = 90 + (R - W / 2 - 1) * Math.sin(s.a0)
              return <line key={`sep-${s.i}`} x1={xi} y1={yi} x2={x} y2={y} className="stroke-card" strokeWidth={2} />
            })}
          </svg>
          <div className="flex w-full min-w-0 flex-col gap-2">
            <p className="text-center sm:text-left">
              <span className="block text-sm text-muted">Total{group ? ` em ${group.name}` : ''}</span>
              <Money cents={total} size="md" />
            </p>
            <ol className="flex flex-col gap-1">
              {slices.map((s) => {
                const pct = Math.round((s.d.current / Math.max(total, 1)) * 100)
                const canOpen = !group && s.d.categoryId !== null && tree.some((g) => g.id === s.d.categoryId && g.children.length > 0)
                const content = (
                  <>
                    <span data-color={s.color} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-4 bg-[var(--dot-bg)] text-xs font-bold text-[var(--dot-fg)]"
                      style={{ borderColor: `color-mix(in srgb, var(--dot-fg) ${Math.round(s.shade * 100)}%, transparent)` }} aria-hidden="true">{s.i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{canOpen && <span className="sr-only">Abrir </span>}{s.name}</span>
                    <span className="whitespace-nowrap text-sm"><Money cents={s.d.current} className="font-bold" /> <span className="text-muted">{pct}%</span></span>
                  </>
                )
                return (
                  <li key={s.d.categoryId ?? 'none'}>
                    {canOpen ? (
                      <button type="button" onClick={() => setOpen(s.d.categoryId)}
                        className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2 text-left transition hover:bg-card2 active:scale-[.99]">{content}</button>
                    ) : <span className="flex min-h-11 items-center gap-2 px-2">{content}</span>}
                  </li>
                )
              })}
            </ol>
          </div>
        </div>
      )}
    </Card>
  )
}
