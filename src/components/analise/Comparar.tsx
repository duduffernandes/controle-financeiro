import { useId } from 'react'
import { Vazio } from '../ui'
import { monthsBack } from '../../domain/analysis'
import { averageOf, compareMonths } from '../../domain/compare'
import { monthLabel, monthOf, shiftMonth, type YearMonth } from '../../lib/months'
import { Money } from '../Money'
import type { Analise } from './useAnalise'
import { Box, groupInfo } from './parts'

/** Lado A: um mês ou a média dos N meses antes de B. */
export type LadoA = YearMonth | 'media'

/** Comparar meses: gasto por categoria de A contra B, com barras para os dois lados e atalhos. */
export function Comparar({ a, month, today, window, sideA, sideB, onChange }: {
  a: Analise; month: YearMonth; today: string; window: number
  sideA: LadoA | null; sideB: YearMonth | null
  onChange: (next: { a: LadoA; b: YearMonth }) => void
}) {
  const ids = useId()
  const current = monthOf(today)
  const b = sideB && sideB <= current ? sideB : month
  const A: LadoA = sideA ?? shiftMonth(b, -1)
  const options = monthsBack(current, 25).reverse()
  const avgMonths = monthsBack(shiftMonth(b, -1), window).filter((m) => a.dataMonths.has(m))
  const mapA = A === 'media' ? averageOf(avgMonths.map((m) => a.groupTotals(m))) : a.groupTotals(A)
  const r = compareMonths(mapA, a.groupTotals(b))
  const nameA = A === 'media' ? `Média ${window}m` : shortLabel(A)
  const nameB = shortLabel(b)
  const maxAbs = Math.max(1, ...r.rows.map((x) => Math.abs(x.diff)))
  const noData = (m: YearMonth) => !a.dataMonths.has(m)
  const shortcuts: [string, LadoA][] = [['Mês passado', shiftMonth(b, -1)], ['Mesmo mês ano passado', shiftMonth(b, -12)], [`Média ${window}m`, 'media']]
  const sel = 'min-h-11 w-full rounded-2xl border border-line bg-card px-3 text-sm font-semibold'

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5">
      <aside aria-label="Escolher os meses" className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6 lg:order-2">
        <Box id="an-cmp-escolha" title="Comparar" icon="sliders">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={`${ids}-a`}>Mês A
              <select id={`${ids}-a`} className={sel} value={A} onChange={(e) => onChange({ a: e.target.value, b })}>
                <option value="media">Média {window}m (antes de B)</option>
                {options.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={`${ids}-b`}>Mês B
              <select id={`${ids}-b`} className={sel} value={b} onChange={(e) => onChange({ a: A, b: e.target.value })}>
                {options.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
            </label>
          </div>
          <div role="group" aria-label="Atalhos" className="flex flex-wrap gap-2">
            {shortcuts.map(([t, v]) => (
              <button key={t} type="button" aria-pressed={A === v} onClick={() => onChange({ a: v, b })}
                className={`min-h-11 rounded-full border px-3 text-sm font-semibold ${A === v ? 'border-brand bg-brand/10 text-brand' : 'border-line bg-card'}`}>{t}</button>
            ))}
          </div>
          {(A !== 'media' && noData(A)) && <p className="text-xs text-warn">{monthLabel(A)} não tem nenhum lançamento: a comparação fica com zero.</p>}
          {b === current && <p className="text-xs text-muted">{monthLabel(b)} ainda está em andamento: conta até hoje.</p>}
        </Box>
        <Box id="an-cmp-resumo" title="Resumo" icon="receipt">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <p className={`flex flex-col rounded-2xl px-3 py-2 ${r.diff > 0 ? 'bg-bad-bg text-bad' : 'bg-ok-bg text-ok'}`}>
              <span className="text-xs font-semibold">{r.diff > 0 ? 'Gastou a mais' : 'Gastou a menos'}</span><Money cents={Math.abs(r.diff)} className="font-bold" />
            </p>
            <p className="flex flex-col rounded-2xl bg-card2 px-3 py-2">
              <span className="text-xs font-semibold text-muted">Categorias</span>
              <span className="font-bold">{r.up} ↑ · {r.down} ↓<span className="sr-only"> ({r.up} subiram, {r.down} desceram)</span></span>
            </p>
          </div>
          {(r.biggestUp || r.biggestDown) && (
            <p className="text-xs text-muted">O que mais mudou:{' '}
              {r.biggestUp && <strong className="text-ink">{groupInfo(a.cats, r.biggestUp.id).name} (+<Money cents={r.biggestUp.diff} />)</strong>}
              {r.biggestUp && r.biggestDown && ' e '}
              {r.biggestDown && <strong className="text-ink">{groupInfo(a.cats, r.biggestDown.id).name} (−<Money cents={-r.biggestDown.diff} />)</strong>}.
            </p>
          )}
        </Box>
      </aside>

      <section aria-labelledby="an-cmp-t" className="min-w-0 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] md:p-5 lg:order-1">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="an-cmp-t" className="text-base font-bold">{nameA} × {nameB}</h2>
          <span className="text-xs text-muted">← gastou menos · gastou mais →</span>
        </div>
        {r.rows.length === 0 ? <Vazio icon="equal">Nenhum gasto nos dois meses.</Vazio> : (
          <ul className="divide-y divide-line">
            {r.rows.map((x) => {
              const w = (Math.abs(x.diff) / maxAbs) * 50
              return (
                <li key={x.id ?? 'none'} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2.5 text-sm md:grid-cols-[minmax(0,10rem)_5.5rem_5.5rem_minmax(0,1fr)_6rem]">
                  <span className="truncate font-semibold">{groupInfo(a.cats, x.id).name}</span>
                  <span className="text-right text-xs text-muted md:order-none md:text-sm"><span className="md:hidden"><Money cents={x.a} /> → <Money cents={x.b} className="font-semibold text-ink" /></span><span className="hidden md:inline"><Money cents={x.a} /></span></span>
                  <span className="hidden text-right font-semibold md:block"><Money cents={x.b} /></span>
                  <span aria-hidden="true" className="relative col-span-2 h-2.5 md:col-span-1">
                    <span className="absolute inset-y-[-3px] left-1/2 w-px bg-line" />
                    {x.diff !== 0 && <span className={`absolute inset-y-0 rounded-full ${x.diff > 0 ? 'left-1/2 bg-bad' : 'right-1/2 bg-ok'}`} style={{ width: `${w}%` }} />}
                  </span>
                  <span className={`num hidden text-right font-bold md:block ${x.diff > 0 ? 'text-bad' : x.diff < 0 ? 'text-ok' : 'text-muted'}`}>
                    {x.diff > 0 ? '+ ' : x.diff < 0 ? '− ' : ''}<Money cents={Math.abs(x.diff)} />
                  </span>
                  <span className="sr-only">{x.diff > 0 ? 'gastou mais' : x.diff < 0 ? 'gastou menos' : 'igual'}</span>
                </li>
              )
            })}
          </ul>
        )}
        <p className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 border-t border-line pt-3 text-sm font-bold">
          <span>Total destas categorias</span>
          <span className="num"><Money cents={r.totalA} className="font-normal text-muted" /> → <Money cents={r.totalB} /> <span className={r.diff > 0 ? 'text-bad' : 'text-ok'}>({r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}<Money cents={Math.abs(r.diff)} />)</span></span>
        </p>
      </section>
    </div>
  )
}

const shortLabel = (m: YearMonth) => monthLabel(m)
