import type { ReactNode } from 'react'
import type { CatLite } from '../../domain/categoryTree'
import type { CostView } from '../../domain/costView'
import type { YearMonth } from '../../lib/months'
import { Icon, type IconName } from '../icons'

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
/** "dez" */
export const mon = (ym: YearMonth) => SHORT[Number(ym.slice(5, 7)) - 1] ?? ''
/** "dez/26" */
export const monYear = (ym: YearMonth) => `${mon(ym)}/${ym.slice(2, 4)}`

/** Caixa da Análise: região com título (e ícone) e, à direita, uma nota curta. */
export function Box({ id, title, icon, note, children, className = '' }: {
  id: string; title: string; icon?: IconName; note?: ReactNode; children: ReactNode; className?: string
}) {
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] md:p-5 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={id} className="flex items-center gap-2 text-base font-bold">{icon && <Icon name={icon} size={18} className="text-muted" />}{title}</h2>
        {note && <span className="text-xs text-muted">{note}</span>}
      </div>
      {children}
    </section>
  )
}

export const groupInfo = (cats: readonly CatLite[], id: string | null) => {
  const c = cats.find((x) => x.id === id)
  return { name: id === null ? 'Sem categoria' : c?.name ?? 'Categoria removida', icon: c?.icon ?? 'dots', color: c?.color ?? 'slate' }
}

/** % contra a média: gastar mais é ruim (vermelho), menos é bom (verde); ±5% = na média. */
export function Pct({ pct, className = '' }: { pct: number | null; className?: string }) {
  if (pct === null) return <span className={`text-xs text-muted ${className}`}>novo</span>
  const near = Math.abs(pct) <= 5
  const tone = near ? 'text-muted' : pct > 0 ? 'text-bad' : 'text-ok'
  const text = near ? '= média' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`
  const sr = near ? 'na média' : pct > 0 ? 'acima da média' : 'abaixo da média'
  return <span className={`num whitespace-nowrap font-bold ${tone} ${className}`}>{text}<span className="sr-only"> ({sr})</span></span>
}

/** Link para os lançamentos: os meus (Meu/Tudo) ou a lista da Casa. */
export function listLink(view: CostView, month: YearMonth, categoryId?: string | null): string {
  if (view === 'house') return `/casa?mes=${month}${categoryId !== undefined ? `&categoria=${categoryId ?? 'none'}` : ''}#lista-casa`
  return `/lancamentos?mes=${month}${categoryId ? `&categoria=${categoryId}` : ''}`
}
