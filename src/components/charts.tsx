/**
 * Gráficos do painel, em SVG próprio (sem bibliotecas de terceiros).
 * Regras: barras finas com ponta arredondada, linha de 2 px, média tracejada com nome e valor,
 * destaque na cor principal e contexto em cinza, dica no toque/mouse/teclado e versão em tabela.
 */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { formatCents, type Cents } from '../lib/money'
import { usePrefs } from '../lib/PrefsContext'
import type { VsAverage } from '../domain/dashboard'
import { indicatorFor } from '../domain/indicators'
import { useNavigate } from 'react-router'
import { Pill } from './ui'

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(320)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => { if (e) setW(Math.max(160, Math.floor(e.contentRect.width))) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

/** Valor curto para eixos e rótulos: R$ 1,2 mil / R$ 12 mil / R$ 850. */
export function compactBRL(cents: Cents): string {
  const v = cents / 100
  const a = Math.abs(v)
  const sign = v < 0 ? '−' : ''
  if (a >= 1_000_000) return `${sign}R$ ${(a / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`
  if (a >= 10_000) return `${sign}R$ ${Math.round(a / 1000).toLocaleString('pt-BR')} mil`
  if (a >= 1000) return `${sign}R$ ${(a / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
  return `${sign}R$ ${Math.round(a).toLocaleString('pt-BR')}`
}

function niceMax(v: number): number {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}

// ----------------------------------------------------------------------------
// Indicador de aumento/redução contra a média
// ----------------------------------------------------------------------------
export function Delta({ vs, goodWhen, what = 'da média', compact = false }: {
  vs: VsAverage; goodWhen: 'up' | 'down'; what?: string; compact?: boolean
}) {
  const { prefs } = usePrefs()
  const kind = indicatorFor(vs, goodWhen)
  if (kind === null || vs.diff === null) return <span className="text-sm text-muted">{compact ? 'Sem média ainda' : 'Sem meses anteriores para comparar'}</span>
  const pct = vs.pct === null ? '' : `${vs.pct > 0 ? '+' : ''}${Math.round(vs.pct)}%`
  if (kind === 'equal') return <Pill kind="equal">Dentro {what}{!compact && pct && ` (${pct})`}</Pill>
  const up = vs.verdict === 'above'
  const amount = prefs.hideValues ? '' : `${formatCents(Math.abs(vs.diff))} `
  return (
    <Pill kind={kind}>
      {compact ? <>{pct || (up ? 'acima' : 'abaixo')} vs média</> : <>{amount}{up ? 'acima' : 'abaixo'} {what}{pct && ` (${pct})`}</>}
    </Pill>
  )
}

// ----------------------------------------------------------------------------
// Minigráfico (tendência dentro de um cartão de resumo)
// ----------------------------------------------------------------------------
export function Sparkline({ values, label }: { values: (Cents | null)[]; label: string }) {
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null)
  if (pts.length < 2) return null
  const W = 96
  const H = 28
  const min = Math.min(...pts.map((p) => p.v))
  const max = Math.max(...pts.map((p) => p.v))
  const x = (i: number) => 2 + (i / (values.length - 1)) * (W - 6)
  const y = (v: number) => H - 4 - (max === min ? 0.5 : (v - min) / (max - min)) * (H - 8)
  const last = pts[pts.length - 1]
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="shrink-0 overflow-visible">
      <polyline points={pts.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')} fill="none" stroke="var(--color-chart)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {last && <circle cx={x(last.i)} cy={y(last.v)} r="4" fill="var(--color-brand)" stroke="var(--color-card)" strokeWidth="2" />}
    </svg>
  )
}

function TableToggle({ children, caption }: { children: ReactNode; caption: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" className="min-h-11 text-sm text-muted underline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Esconder tabela' : 'Ver em tabela'}<span className="sr-only">: {caption}</span>
      </button>
      {open && children}
    </div>
  )
}

// ----------------------------------------------------------------------------
// Colunas (meses ou faturas), com média tracejada
// ----------------------------------------------------------------------------
export interface Column {
  key: string; label: string; cents: Cents | null; highlight?: boolean; note?: string
  /** Tocar/clicar na barra abre esta tela (ex.: os lançamentos do mês) */
  href?: string
  /** Cor própria: verde, laranja, vermelho, azul principal ou azul do contexto */
  tone?: 'ok' | 'warn' | 'bad' | 'brand' | 'chart'
}

const TONE = { ok: 'var(--color-ok)', warn: 'var(--color-warn)', bad: 'var(--color-bad)', brand: 'var(--color-brand)', chart: 'var(--color-chart)' }

export function ColumnChart({ columns, average, max: maxLine = null, legend = false, caption, height = 150, labels = false }: {
  columns: Column[]; average: { cents: Cents; label: string } | null; caption: string; height?: number
  /** Linha laranja do maior mês (regra da barra com alvo) */
  max?: { cents: Cents; label: string } | null
  /** Legenda das cores verde/laranja/vermelho */
  legend?: boolean
  /** Valor curto em cima de cada barra */
  labels?: boolean
}) {
  const { prefs } = usePrefs()
  const navigate = useNavigate()
  const hide = prefs.hideValues
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const id = useId()
  const showLabels = labels && !hide
  const left = hide || showLabels ? 8 : 62
  const top = showLabels ? 22 : 18
  const bottom = 24
  const plotW = width - left - 8
  const plotH = height - top - bottom
  const max = niceMax(Math.max(1, ...columns.map((c) => c.cents ?? 0), average?.cents ?? 0, maxLine?.cents ?? 0))
  const lowest = Math.min(0, ...columns.map((c) => c.cents ?? 0))
  const min = lowest < 0 ? -niceMax(-lowest) : 0
  const band = plotW / Math.max(1, columns.length)
  const barW = Math.min(24, band * 0.6)
  const y = (v: number) => top + plotH - ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * plotH
  const ticks = min < 0 ? [min, 0, max] : [0, max]
  const fmt = (c: Cents | null) => (c === null ? 'sem dados' : hide ? 'R$ •••' : formatCents(c))
  const act = active !== null ? columns[active] : undefined
  const fill = (c: Column) => TONE[c.tone ?? (c.highlight ? 'brand' : 'chart')]

  return (
    <figure className="flex flex-col gap-1">
      <div ref={ref} className="relative w-full">
        <svg width={width} height={height} role="group" aria-labelledby={`${id}-cap`} className="block select-none">
          {!hide && !showLabels && ticks.map((t) => (
            <g key={t}>
              <line x1={left} x2={width - 8} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth="1" />
              <text x={left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)" className="num">{compactBRL(t)}</text>
            </g>
          ))}
          {(hide || showLabels) && <line x1={left} x2={width - 8} y1={y(0)} y2={y(0)} stroke="var(--color-line)" strokeWidth="1" />}
          {columns.map((c, i) => {
            const cx = left + band * i + band / 2
            const v = c.cents ?? 0
            const neg = v < 0
            const h = c.cents === null ? 0 : Math.max(v !== 0 ? 2 : 0, Math.abs(y(0) - y(v)))
            const r = Math.min(4, barW / 2, h)
            const x0 = cx - barW / 2
            const y0 = y(0) - h
            const path = h <= 0 ? '' : neg
              ? `M${x0},${y(0)} V${y(0) + h - r} Q${x0},${y(0) + h} ${x0 + r},${y(0) + h} H${x0 + barW - r} Q${x0 + barW},${y(0) + h} ${x0 + barW},${y(0) + h - r} V${y(0)} Z`
              : `M${x0},${y(0)} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + barW - r} Q${x0 + barW},${y0} ${x0 + barW},${y0 + r} V${y(0)} Z`
            const name = `${c.label}: ${fmt(c.cents)}${c.note ? ` (${c.note})` : ''}`
            const go = c.href
            return (
              <g key={c.key} tabIndex={0} role={go ? 'link' : 'img'} aria-label={go ? `${name}. Ver os lançamentos` : name}
                onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
                onClick={go ? () => { void navigate(go) } : undefined}
                onKeyDown={go ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void navigate(go) } } : undefined}
                className={`${go ? 'cursor-pointer' : 'cursor-default'} outline-none`}>
                <rect x={left + band * i} y={top - (showLabels ? 18 : 0)} width={band} height={plotH + bottom + (showLabels ? 18 : 0)} fill="transparent" />
                {path && <path d={path} fill={fill(c)} opacity={active === null || active === i ? 1 : 0.55} />}
                {path && c.highlight && c.tone && <path d={path} fill="none" stroke="var(--color-ink)" strokeWidth="1.5" />}
                {active === i && <rect x={left + band * i + 1} y={top - 2} width={band - 2} height={plotH + 4} fill="none" stroke="var(--color-accent)" strokeWidth="2" rx="6" />}
              </g>
            )
          })}
          {/* Textos fora das barras clicáveis: o nome falado de cada barra já tem mês e valor */}
          <g aria-hidden="true" pointerEvents="none">
            {columns.map((c, i) => {
              const cx = left + band * i + band / 2
              const v = c.cents ?? 0
              const h = c.cents === null ? 0 : Math.max(v !== 0 ? 2 : 0, Math.abs(y(0) - y(v)))
              return (
                <g key={c.key}>
                  {showLabels && c.cents !== null && (band >= 34 || c.highlight) && (
                    <text x={cx} y={v < 0 ? y(0) + h + 12 : y(0) - h - 5} textAnchor="middle" fontSize="10.5" fontWeight={c.highlight ? 700 : 500}
                      fill="var(--color-ink)" className="num">{compactBRL(v).replace('R$ ', '')}</text>
                  )}
                  {c.cents === null && <text x={cx} y={y(0) - 6} textAnchor="middle" fontSize="11" fill="var(--color-muted)">—</text>}
                  <text x={cx} y={height - 6} textAnchor="middle" fontSize="11" fill={c.highlight ? 'var(--color-ink)' : 'var(--color-muted)'} fontWeight={c.highlight ? 600 : 400}>{band < 28 ? c.label.slice(0, 1).toUpperCase() : band < 44 ? c.label.slice(0, 3) : c.label}</text>
                </g>
              )
            })}
          </g>
          {average && (
            <g pointerEvents="none">
              <line x1={left} x2={width - 8} y1={y(average.cents)} y2={y(average.cents)} stroke="var(--color-muted)" strokeWidth="1.5" strokeDasharray="6 4" />
            </g>
          )}
          {maxLine && (
            <g pointerEvents="none">
              <line x1={left} x2={width - 8} y1={y(maxLine.cents)} y2={y(maxLine.cents)} stroke="var(--color-warn)" strokeWidth="1.5" strokeDasharray="6 4" />
            </g>
          )}
        </svg>
        {act && (
          <div role="status" className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-line bg-card px-2 py-1 text-sm shadow"
            style={{ left: Math.min(Math.max(left + band * (active ?? 0) + band / 2, 70), width - 70), top: 0 }}>
            <strong className="num block">{fmt(act.cents)}</strong>
            <span className="text-muted">{act.label}{act.note ? ` · ${act.note}` : ''}</span>
          </div>
        )}
      </div>
      {average && (
        <p className="flex items-center gap-2 text-xs text-muted">
          <svg width="22" height="6" aria-hidden="true"><line x1="0" x2="22" y1="3" y2="3" stroke="var(--color-muted)" strokeWidth="1.5" strokeDasharray="6 4" /></svg>
          {average.label}: <span className="num">{hide ? 'R$ •••' : formatCents(average.cents)}</span>
        </p>
      )}
      {maxLine && (
        <p className="flex items-center gap-2 text-xs font-semibold text-warn">
          <svg width="22" height="6" aria-hidden="true"><line x1="0" x2="22" y1="3" y2="3" stroke="var(--color-warn)" strokeWidth="1.5" strokeDasharray="6 4" /></svg>
          {maxLine.label}: <span className="num">{hide ? 'R$ •••' : formatCents(maxLine.cents)}</span>
        </p>
      )}
      {legend && (
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="size-2.5 rounded-sm bg-ok" />Até a média</span>
          <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="size-2.5 rounded-sm bg-warn" />Acima da média</span>
          <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="size-2.5 rounded-sm bg-bad" />Maior mês</span>
        </p>
      )}
      <figcaption id={`${id}-cap`} className="sr-only">{caption}</figcaption>
      <TableToggle caption={caption}>
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="text-left text-muted"><tr><th className="font-normal">Período</th><th className="text-right font-normal">Valor</th></tr></thead>
          <tbody className="divide-y divide-line">
            {columns.map((c) => <tr key={c.key}><td className="py-1">{c.label}{c.note ? ` (${c.note})` : ''}</td><td className="num text-right">{fmt(c.cents)}</td></tr>)}
            {average && <tr><td className="py-1">{average.label}</td><td className="num text-right">{fmt(average.cents)}</td></tr>}
            {maxLine && <tr><td className="py-1">{maxLine.label}</td><td className="num text-right">{fmt(maxLine.cents)}</td></tr>}
          </tbody>
        </table>
      </TableToggle>
    </figure>
  )
}

// ----------------------------------------------------------------------------
// Linha do saldo, com guia vertical que segue o dedo/mouse e as setas do teclado
// ----------------------------------------------------------------------------
export function BalanceLine({ points, average, caption, height = 150, tableRows }: {
  points: { date: string; label: string; cents: Cents }[]
  average: { cents: Cents; label: string } | null
  caption: string
  height?: number
  /** Linhas da versão em tabela (por exemplo, o saldo no fim de cada mês) */
  tableRows: { label: string; cents: Cents }[]
}) {
  const { prefs } = usePrefs()
  const hide = prefs.hideValues
  const [ref, width] = useWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const id = useId()
  if (points.length < 2) return null
  const left = hide ? 8 : 62
  const top = 16
  const bottom = 22
  const plotW = width - left - 12
  const plotH = height - top - bottom
  const values = [...points.map((p) => p.cents), ...(average ? [average.cents] : [])]
  let min = Math.min(...values, 0)
  let max = Math.max(...values)
  if (max === min) { max += 100; min -= 100 }
  max = niceMax(max)
  const x = (i: number) => left + (i / (points.length - 1)) * plotW
  const y = (v: number) => top + plotH - ((v - min) / (max - min)) * plotH
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.cents).toFixed(1)}`).join(' ')
  const last = points[points.length - 1]
  const act = active !== null ? points[active] : undefined
  const fmt = (c: Cents) => (hide ? 'R$ •••' : formatCents(c))
  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect()
    const i = Math.round(((clientX - r.left - left) / plotW) * (points.length - 1))
    setActive(Math.max(0, Math.min(points.length - 1, i)))
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    setActive((a) => Math.max(0, Math.min(points.length - 1, (a ?? points.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1))))
  }
  // Rótulos do eixo X: começo, meio e fim
  const xTicks = [0, Math.floor((points.length - 1) / 2), points.length - 1]

  return (
    <figure className="flex flex-col gap-1">
      <div ref={ref} className="relative w-full">
        <svg width={width} height={height} tabIndex={0} role="img" aria-labelledby={`${id}-cap`} onKeyDown={onKey}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget)} onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
          onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)} className="block touch-pan-y select-none">
          {!hide && [min, (min + max) / 2, max].map((t) => (
            <g key={t}>
              <line x1={left} x2={width - 12} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth="1" />
              <text x={left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)" className="num">{compactBRL(t)}</text>
            </g>
          ))}
          {min < 0 && <line x1={left} x2={width - 12} y1={y(0)} y2={y(0)} stroke="var(--color-muted)" strokeWidth="1" />}
          <path d={`${d} L${x(points.length - 1)},${y(Math.max(min, 0))} L${x(0)},${y(Math.max(min, 0))} Z`} fill="var(--color-brand)" opacity="0.08" />
          <path d={d} fill="none" stroke="var(--color-brand)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {average && (
            <g pointerEvents="none">
              <line x1={left} x2={width - 12} y1={y(average.cents)} y2={y(average.cents)} stroke="var(--color-muted)" strokeWidth="1.5" strokeDasharray="6 4" />
            </g>
          )}
          {last && <circle cx={x(points.length - 1)} cy={y(last.cents)} r="4" fill="var(--color-brand)" stroke="var(--color-card)" strokeWidth="2" />}
          {act && active !== null && (
            <g pointerEvents="none">
              <line x1={x(active)} x2={x(active)} y1={top} y2={top + plotH} stroke="var(--color-muted)" strokeWidth="1" />
              <circle cx={x(active)} cy={y(act.cents)} r="5" fill="var(--color-brand)" stroke="var(--color-card)" strokeWidth="2" />
            </g>
          )}
          {xTicks.map((i, k) => (
            <text key={i} x={x(i)} y={height - 5} fontSize="11" fill="var(--color-muted)" textAnchor={k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}>{points[i]?.label}</text>
          ))}
        </svg>
        {act && active !== null && (
          <div role="status" className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-line bg-card px-2 py-1 text-sm shadow"
            style={{ left: Math.min(Math.max(x(active), 70), width - 70), top: 0 }}>
            <strong className="num block">{fmt(act.cents)}</strong>
            <span className="text-muted">{act.label}</span>
          </div>
        )}
      </div>
      {average && (
        <p className="flex items-center gap-2 text-xs text-muted">
          <svg width="22" height="6" aria-hidden="true"><line x1="0" x2="22" y1="3" y2="3" stroke="var(--color-muted)" strokeWidth="1.5" strokeDasharray="6 4" /></svg>
          {average.label}: <span className="num">{hide ? 'R$ •••' : formatCents(average.cents)}</span>
        </p>
      )}
      <figcaption id={`${id}-cap`} className="sr-only">{caption}. Use as setas para ver cada dia.</figcaption>
      <TableToggle caption={caption}>
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="text-left text-muted"><tr><th className="font-normal">Data</th><th className="text-right font-normal">Saldo</th></tr></thead>
          <tbody className="divide-y divide-line">
            {tableRows.map((r) => <tr key={r.label}><td className="py-1">{r.label}</td><td className="num text-right">{fmt(r.cents)}</td></tr>)}
            {average && <tr><td className="py-1">{average.label}</td><td className="num text-right">{fmt(average.cents)}</td></tr>}
          </tbody>
        </table>
      </TableToggle>
    </figure>
  )
}
