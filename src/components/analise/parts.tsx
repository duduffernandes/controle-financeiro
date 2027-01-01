import type { ReactNode } from 'react'
import { Vazio } from '../ui'
import { Link } from 'react-router'
import { Money } from '../Money'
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
  if (pct === null) return <span className={`text-xs text-muted ${className}`}>Novo</span>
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

/** Rosca "Pra onde foi o dinheiro": 5 maiores grupos + Outras; a legenda abre os lançamentos. */
export function OndeFoi({ groups, cats, linkOf, subtitle, id = 'an-onde', children }: {
  groups: { categoryId: string | null; current: number }[]; cats: Parameters<typeof groupInfo>[0]; linkOf: (id: string | null | undefined) => string; subtitle?: string; id?: string; children?: ReactNode
}) {
  const items = groups.filter((g) => g.current > 0)
  const total = items.reduce((t, g) => t + g.current, 0)
  const top = items.slice(0, 5)
  const rest = total - top.reduce((t, g) => t + g.current, 0)
  const slices = [...top.map((g) => ({ ...groupInfo(cats, g.categoryId), id: g.categoryId, cents: g.current })), ...(rest > 0 ? [{ name: 'Outras', icon: 'dots', color: 'slate', id: undefined, cents: rest }] : [])]
  const R = 42
  const C = 2 * Math.PI * R
  let acc = 0
  return (
    <Box id={id} title="Pra onde foi o dinheiro" icon="pie" {...(subtitle ? { note: subtitle } : {})}>
      {total === 0 ? <Vazio icon="pie">Nenhum gasto neste mês ainda.</Vazio> : (
        <div className="flex min-w-0 items-center gap-4">
          <svg viewBox="0 0 110 110" width="110" height="110" aria-hidden="true" className="shrink-0 -rotate-90">
            {slices.map((sl) => {
              const len = (sl.cents / total) * C
              const el = <circle key={sl.name} data-color={sl.color} cx="55" cy="55" r={R} fill="none" strokeWidth="16"
                stroke="var(--dot-fg)" strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-acc} />
              acc += len
              return el
            })}
          </svg>
          <ul className="flex min-w-0 flex-1 flex-col text-sm">
            {slices.map((sl) => (
              <li key={sl.name}>
                <Link to={linkOf(sl.id)} className="flex min-h-8 items-center gap-2 rounded-lg px-1 hover:bg-card2">
                  <span aria-hidden="true" data-color={sl.color} className="size-2.5 shrink-0 rounded-sm bg-[var(--dot-fg)]" />
                  <span className="min-w-0 flex-1 truncate">{sl.name}</span>
                  <span className="num font-semibold">{Math.round((sl.cents / total) * 100)}%</span>
                  <span className="sr-only">: <Money cents={sl.cents} /></span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {total > 0 && <p className="text-xs text-muted">Total <Money cents={total} className="font-semibold text-ink" /></p>}
      {children}
    </Box>
  )
}
