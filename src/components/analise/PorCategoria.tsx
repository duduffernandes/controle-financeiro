import { Link } from 'react-router'
import { Vazio } from '../ui'
import { displayName } from '../../domain/cleanName'
import { topMerchants, type CategoryStat } from '../../domain/analysis'
import { rollupDrivers } from '../../domain/categoryTree'
import { targetBar } from '../../domain/targetBar'
import type { CostView } from '../../domain/costView'
import { monthOf, type YearMonth, monthsText } from '../../lib/months'
import { useMedia } from '../../lib/useMedia'
import { ColumnChart } from '../charts'
import { CategoryDot } from '../CategoryIcon'
import { Money } from '../Money'
import { Sheet } from '../layout/Sheet'
import { BarraAlvo } from '../home/Caixa'
import type { Analise } from './useAnalise'
import { Pct, groupInfo, listLink, mon } from './parts'

const key = (id: string | null) => id ?? 'none'

/** Por categoria: tabela (computador) ou lista (celular); o detalhe fica ao lado ou numa janela que sobe. */
export function PorCategoria({ a, view, month, today, window, selected, onSelect }: {
  a: Analise; view: CostView; month: YearMonth; today: string; window: number
  selected: string | null; onSelect: (id: string | null) => void
}) {
  const wide = useMedia('(min-width: 1024px)')
  const stats = a.stats
  if (stats.length === 0) return <div className="rounded-3xl bg-card p-5"><Vazio icon="pie">Nenhum gasto neste mês ainda.</Vazio></div>
  // No computador sempre há um aberto (o primeiro, se nada foi escolhido)
  const chosen = stats.find((s) => key(s.id) === selected) ?? (wide ? stats[0] : undefined)
  const detail = chosen && <Detalhe s={chosen} a={a} view={view} month={month} today={today} window={window} inSheet={!wide} />
  const name = (s: CategoryStat) => groupInfo(a.cats, s.id)
  const total = stats.reduce((t, s) => t + s.current, 0)

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-5">
      {wide ? (
        <section aria-labelledby="an-cat-t" className="@container min-w-0 overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
          <h2 id="an-cat-t" className="sr-only">Categorias de {mon(month)}</h2>
          <table className="w-full text-sm">
            <thead className="bg-card2 text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-semibold">Categoria</th>
                <th scope="col" className="px-2 py-3 text-right font-semibold capitalize">{mon(month)}</th>
                <th scope="col" className="px-2 py-3 text-right font-semibold">Média {window}m</th>
                <th scope="col" className="hidden px-2 py-3 text-right font-semibold @2xl:table-cell">Máximo</th>
                <th scope="col" className="px-2 py-3 text-right font-semibold">Vs. média</th>
                <th scope="col" className="hidden px-4 py-3 text-right font-semibold @3xl:table-cell">{monthsText(window + 1)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {stats.map((s) => {
                const g = name(s)
                const on = chosen === s
                return (
                  <tr key={key(s.id)} className={on ? 'bg-card2' : 'hover:bg-card2/60'}>
                    <th scope="row" className="px-4 py-2 text-left font-semibold">
                      <button type="button" aria-pressed={on} onClick={() => onSelect(key(s.id))}
                        className="flex min-h-11 w-full items-center gap-3 text-left">
                        <CategoryDot icon={g.icon} color={g.color} size={32} />{g.name}
                      </button>
                    </th>
                    <td className="whitespace-nowrap px-2 text-right font-bold"><Money cents={s.current} /></td>
                    <td className="whitespace-nowrap px-2 text-right text-muted">{s.average !== null ? <Money cents={s.average} /> : '—'}</td>
                    <td className="hidden whitespace-nowrap px-2 text-right text-muted @2xl:table-cell">{s.max !== null ? <Money cents={s.max} /> : '—'}</td>
                    <td className="px-2 text-right"><Pct pct={s.pct} /></td>
                    <td className="hidden px-4 @3xl:table-cell"><Mini s={s} month={month} /></td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="border-t border-line bg-card2 text-sm">
              <tr><th scope="row" className="px-4 py-3 text-left">Total destas categorias</th><td className="whitespace-nowrap px-2 text-right font-bold"><Money cents={total} /></td><td colSpan={4} /></tr>
            </tfoot>
          </table>
        </section>
      ) : (
        <section aria-labelledby="an-cat-t" className="min-w-0 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <h2 id="an-cat-t" className="text-base font-bold">Categorias de {mon(month)}</h2>
            <span className="text-xs text-muted">Maior gasto primeiro</span>
          </div>
          <ul className="divide-y divide-line">
            {stats.map((s) => {
              const g = name(s)
              return (
                <li key={key(s.id)}>
                  <button type="button" onClick={() => onSelect(key(s.id))}
                    className="grid min-h-14 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2 text-left">
                    <CategoryDot icon={g.icon} color={g.color} size={36} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{g.name}</span>
                      <span className="block text-xs text-muted">{s.average !== null ? <>Média <Money cents={s.average} /></> : 'Sem média ainda'}</span>
                    </span>
                    <span className="flex flex-col items-end gap-0.5 text-sm">
                      <Money cents={s.current} className="font-bold" />
                      <Pct pct={s.pct} className="text-xs" />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="flex justify-between border-t border-line pt-3 text-sm font-semibold">Total destas categorias <Money cents={total} /></p>
        </section>
      )}

      {wide ? (
        detail && <aside aria-label="Detalhe da categoria" className="min-w-0 lg:sticky lg:top-6">{detail}</aside>
      ) : (
        <Sheet open={!!chosen} onClose={() => onSelect(null)} title={chosen ? name(chosen).name : 'Categoria'}>{detail}</Sheet>
      )}
    </div>
  )
}

/** Mini barras dos N + 1 meses (o mês escolhido em destaque). Só visual: os valores estão no detalhe. */
function Mini({ s, month }: { s: CategoryStat; month: YearMonth }) {
  const months = s.months
  const top = Math.max(1, ...months.map((m) => m.cents))
  const tone = s.pct === null || Math.abs(s.pct) <= 5 ? 'bg-chart' : s.pct > 0 ? 'bg-bad' : 'bg-ok'
  return (
    <span aria-hidden="true" className="ml-auto flex h-6 w-24 items-end justify-end gap-1">
      {months.map((m) => (
        <span key={m.month} className={`w-3 rounded-sm ${m.month === month ? tone : 'bg-chart/40'}`} style={{ height: `${Math.max(8, (m.cents / top) * 100)}%` }} />
      ))}
    </span>
  )
}

function Detalhe({ s, a, view, month, today, window, inSheet }: { s: CategoryStat; a: Analise; view: CostView; month: YearMonth; today: string; window: number; inSheet: boolean }) {
  const g = groupInfo(a.cats, s.id)
  const bar = targetBar(s.current, s.average, s.max)
  const keys = new Set([s.id ?? '∅'])
  const rows = a.rows.map((r) => ({ ...r, categoryId: r.categoryId ?? '∅' }))
  const upTo = month === monthOf(today) ? today : `${month}-31`
  const top = topMerchants(rows, keys, month, upTo, 5)
  const count = rows.filter((r) => keys.has(r.categoryId) && monthOf(r.date) === month && r.date <= upTo).length
  const full = s.months.filter((m) => m.month < month && a.dataMonths.has(m.month)).slice(-window)
  const subs = s.id === null ? [] : rollupDrivers(a.drivers, a.cats, s.id).filter((d) => d.current > 0 || d.average > 0)
  const avg = full.length > 0 ? Math.round(full.reduce((t, m) => t + m.cents, 0) / full.length) : null
  return (
    <section aria-label={`Detalhe de ${g.name}`} className={`flex min-w-0 flex-col gap-3 ${inSheet ? '' : 'rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] md:p-5'}`}>
      <div className="flex items-center justify-between gap-2">
        {inSheet ? <CategoryDot icon={g.icon} color={g.color} size={28} /> : <h3 className="flex items-center gap-2 text-base font-bold"><CategoryDot icon={g.icon} color={g.color} size={28} />{g.name}</h3>}
        {s.pct !== null && Math.abs(s.pct) > 5 && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${s.pct > 0 ? 'bg-bad-bg text-bad' : 'bg-ok-bg text-ok'}`}>{s.pct > 0 ? 'acima' : 'abaixo'} da média</span>
        )}
      </div>
      <div>
        <p className="leading-none"><Money cents={s.current} size="tile" /></p>
        <p className="mt-1 text-sm text-muted">{mon(month)}{month === monthOf(today) ? ' até hoje' : ''}</p>
      </div>
      {s.average !== null && <BarraAlvo bar={bar} label={`${g.name} contra a média`} />}
      {s.average !== null && (
        <p className="text-xs text-muted">Média <Money cents={s.average} /> · <Pct pct={s.pct} /></p>
      )}
      <ColumnChart labels height={150} caption={`Gasto em ${g.name} nos últimos ${monthsText(s.months.length)}`}
        columns={s.months.map((m) => ({ key: m.month, label: mon(m.month), cents: a.dataMonths.has(m.month) ? m.cents : null, highlight: m.month === month, href: listLink(view, m.month, s.id) }))}
        average={avg !== null ? { cents: avg, label: `Média de ${full.length} ${full.length === 1 ? 'mês' : 'meses'}` } : null} />
      {subs.length > 1 && (
        <div>
          <h4 className="mb-1 text-xs font-bold tracking-wide text-muted">Subcategorias</h4>
          <ul className="divide-y divide-line text-sm">
            {subs.map((d) => {
              const c = a.cats.find((x) => x.id === d.categoryId)
              const nm = c ? (c.id === s.id ? `${c.name} (geral)` : c.name) : 'Sem categoria'
              return (
                <li key={key(d.categoryId)}>
                  <Link to={listLink(view, month, d.categoryId)} className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-1 hover:bg-card2">
                    <span className="min-w-0 truncate">{nm}</span>
                    <span className="flex shrink-0 items-center gap-2"><Money cents={d.current} className="font-bold" /><Pct pct={d.average > 0 ? Math.round((d.diff / d.average) * 100) : null} className="w-14 text-right text-xs" /></span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <div>
        <h4 className="mb-1 text-xs font-bold tracking-wide text-muted">Onde mais gastou</h4>
        {top.length === 0 ? <p className="text-sm text-muted">Nada neste mês.</p> : (
          <ul className="divide-y divide-line text-sm">
            {top.map((m) => (
              <li key={m.name} className="flex min-h-11 items-center justify-between gap-3">
                <span className="min-w-0 truncate">{displayName(m.name)}</span>
                <span className="flex shrink-0 items-center gap-2"><Money cents={m.cents} className="font-bold" /><span className="text-xs text-muted">{m.count}×</span></span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Link to={listLink(view, month, s.id)} className="inline-flex min-h-11 w-fit items-center rounded-full bg-brand px-4 text-sm font-semibold text-brand-ink">
        Ver {count === 1 ? 'o lançamento' : `os ${count} lançamentos`} ›
      </Link>
    </section>
  )
}
