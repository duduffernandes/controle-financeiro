import { viewName, type CostView } from '../../domain/costView'
import type { ReactNode } from 'react'
import type { Driver } from '../../domain/average'
import { rollupDrivers, type CatLite } from '../../domain/categoryTree'
import type { IndicatorKind } from '../../domain/indicators'
import type { Cents } from '../../lib/money'
import { CategoryDot } from '../CategoryIcon'
import { Money } from '../Money'
import { Card, Pill } from '../ui'
import { topShares, topVariations } from '../../domain/variations'

// Versões curtas dos 4 gráficos para o painel do Início. A versão completa fica na tela Análise.

/** Selo "+12% vs média": ±5% = dentro da média; gasto subir é ruim. */
export function vsPill(current: number, average: number): { kind: IndicatorKind; text: string; sr: string } | null {
  if (average <= 0) return current > 0 ? { kind: 'equal', text: 'novo', sr: 'sem média anterior' } : null
  const pct = Math.round(((current - average) / average) * 100)
  if (Math.abs(pct) <= 5) return { kind: 'equal', text: 'dentro da média', sr: '' }
  return pct > 0 ? { kind: 'up_bad', text: `+${pct}% vs média`, sr: 'acima da média' } : { kind: 'down_good', text: `${pct}% vs média`, sr: 'abaixo da média' }
}

function SelPill({ current, average }: { current: number; average: number }) {
  const p = vsPill(current, average)
  return p ? <Pill kind={p.kind}>{p.text}{p.sr && <span className="sr-only"> ({p.sr})</span>}</Pill> : null
}

function Box({ id, title, view, children }: { id: string; title: string; view: CostView; children: ReactNode }) {
  return (
    <Card aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id={id} className="text-lg font-bold">{title}</h2>
        <span className="rounded-full bg-card2 px-2.5 py-0.5 text-xs font-semibold text-muted">{viewName(view)}</span>
      </div>
      {children}
    </Card>
  )
}

function Bar({ label, cents, max, tone, color }: { label: ReactNode; cents: Cents; max: number; tone?: string; color?: string }) {
  return (
    <div className="flex flex-col gap-1">
      {label && <span className="min-w-0 truncate text-xs text-muted">{label}</span>}
      <span className="h-2.5 rounded-full bg-neutral-bg" aria-hidden="true">
        <span data-color={color} className={`block h-full rounded-full ${tone ?? 'bg-[var(--dot-fg)]'}`} style={{ width: `${max > 0 ? Math.min(100, (Math.max(cents, 0) / max) * 100) : 0}%` }} />
      </span>
    </div>
  )
}

const groupInfo = (cats: readonly CatLite[], id: string | null) => {
  const c = cats.find((x) => x.id === id)
  return { name: c?.name ?? 'Sem categoria', icon: c?.icon ?? 'dots', color: c?.color ?? 'slate' }
}

export function MediaResumo({ view, subtitle, shown, current, average, months, top, topName, noHistory }: {
  view: CostView; subtitle: string
  /** Valor mostrado (com os "fora da média") */
  shown: Cents
  /** Valor comparado (sem os "fora da média") */
  current: Cents; average: Cents | null; months: number
  /** Categoria que mais puxou para cima (ou nada) */
  top: Driver | undefined; topName: string; noHistory: boolean
}) {
  const max = Math.max(current, average ?? 0)
  return (
    <Box id="media" title="Mês contra a média" view={view}>
      <p className="-mt-2 text-sm text-muted">{subtitle}</p>
      <p className="flex flex-wrap items-center gap-2"><Money cents={shown} size="lg" />{average !== null && <SelPill current={current} average={average} />}</p>
      {noHistory || average === null ? (
        <p className="text-sm text-muted">Ainda não há um mês completo antes deste para comparar.</p>
      ) : (
        <>
          <Bar label="Este mês" cents={current} max={max} tone="bg-brand" />
          <Bar label={<>Média dos {months} {months === 1 ? 'mês' : 'meses'} (<Money cents={average} />)</>} cents={average} max={max} tone="bg-muted" />
          {top && top.average > 0 && (
            <p className="text-sm">Mais acima da média: <strong>{topName}</strong> (+{Math.round((top.diff / top.average) * 100)}%)</p>
          )}
        </>
      )}
    </Box>
  )
}

/** Pra onde foi o dinheiro, curto: os 6 grupos com mais gasto e a % de cada. */
export function OndeFoiResumo({ view, drivers, cats, subtitle }: { view: CostView; drivers: Driver[]; cats: readonly CatLite[]; subtitle: string }) {
  const groups = rollupDrivers(drivers, cats, null).filter((d) => d.current > 0)
  const total = groups.reduce((s, d) => s + d.current, 0)
  const top = topShares(groups, 6)
  const rest = total - top.reduce((s, d) => s + d.current, 0)
  return (
    <Box id="rosca" title="Pra onde foi o dinheiro" view={view}>
      <p className="-mt-2 text-sm text-muted">{subtitle} · total <Money cents={total} className="font-semibold text-ink" /></p>
      {top.length === 0 ? <p className="text-sm text-muted">Nenhum gasto neste mês.</p> : (
        <ul className="flex flex-col gap-2.5">
          {top.map((d) => {
            const g = groupInfo(cats, d.categoryId)
            return (
              <li key={d.categoryId ?? 'none'} className="flex items-center gap-3">
                <CategoryDot icon={g.icon} color={g.color} size={32} />
                <span className="flex min-w-0 grow flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-semibold">{g.name}</span>
                    <span className="shrink-0 whitespace-nowrap"><Money cents={d.current} className="font-bold" /> <span className="text-xs text-muted">{Math.round((d.current / total) * 100)}%</span></span>
                  </span>
                  <Bar label={null} cents={d.current} max={top[0]?.current ?? 1} color={g.color} />
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {rest > 0 && <p className="text-xs text-muted">Outros grupos: <Money cents={rest} /></p>}
    </Box>
  )
}

/** Categorias contra a média, curto: os 6 grupos que mais variaram em %, para cima ou para baixo, com o selo. */
export function CategoriasResumo({ view, drivers, cats, subtitle }: { view: CostView; drivers: Driver[]; cats: readonly CatLite[]; subtitle: string }) {
  const groups = topVariations(rollupDrivers(drivers, cats, null), 6)
  return (
    <Box id="categorias" title="Categorias contra a média" view={view}>
      <p className="-mt-2 text-sm text-muted">{subtitle} · as 6 maiores variações, para cima e para baixo</p>
      {groups.length === 0 ? <p className="text-sm text-muted">Nenhum gasto para comparar.</p> : (
        <ul className="flex flex-col divide-y divide-line">
          {groups.map((d) => {
            const g = groupInfo(cats, d.categoryId)
            return (
              <li key={d.categoryId ?? 'none'} className="flex min-h-12 items-center gap-3 py-1.5">
                <CategoryDot icon={g.icon} color={g.color} size={32} />
                <span className="flex min-w-0 grow flex-col">
                  <span className="truncate text-sm font-semibold">{g.name}</span>
                  <span className="text-xs text-muted">média <Money cents={d.average} /></span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <Money cents={d.current} className="text-sm font-bold" />
                  <SelPill current={d.current} average={d.average} />
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Box>
  )
}
