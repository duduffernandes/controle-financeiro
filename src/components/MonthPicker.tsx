import type { ReactNode } from 'react'
import { Icon } from './icons'
import { monthLabel, shiftMonth, shortMonth, type YearMonth } from '../lib/months'

/**
 * Mês de todas as telas, no mesmo desenho do topo do Início (02/01/27): rótulo pequeno ("Mês" ou o `prefix`),
 * mês curto no celular ("Jan/27") e por extenso no computador; o leitor de tela ouve sempre por extenso.
 * `extra` entra na mesma pílula, depois de um separador (ex.: "Comparar com").
 */
export function MonthPicker({ value, onChange, prefix, max, extra }: {
  value: YearMonth; onChange: (v: YearMonth) => void; prefix?: string; max?: YearMonth; extra?: ReactNode
}) {
  const atMax = max !== undefined && value >= max
  return (
    <div className="flex min-w-0 items-center rounded-full bg-card p-1 shadow-[var(--shadow-soft)] md:bg-card2 md:shadow-none">
      <div className="flex min-w-0 items-center sm:gap-1 sm:px-1" role="group" aria-label={prefix ? 'Fatura' : 'Mês'}>
        <button type="button" onClick={() => onChange(shiftMonth(value, -1))} aria-label={prefix ? 'Fatura anterior' : 'Mês anterior'}
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-card">
          <Icon name="chevronLeft" size={18} />
        </button>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-xs font-semibold text-muted">{prefix ?? 'Mês'}</span>
          <span className="whitespace-nowrap text-sm font-bold sm:min-w-32" aria-live="polite">
            <span aria-hidden="true" className="sm:hidden">{shortMonth(value)}</span>
            <span className="max-sm:sr-only">{monthLabel(value)}</span>
          </span>
        </span>
        <button type="button" onClick={() => onChange(shiftMonth(value, 1))} aria-label={prefix ? 'Próxima fatura' : 'Próximo mês'} disabled={atMax}
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-card disabled:opacity-40">
          <Icon name="chevronRight" size={18} />
        </button>
      </div>
      {extra && <><span aria-hidden="true" className="h-8 w-px shrink-0 bg-line" />{extra}</>}
    </div>
  )
}
