import { Icon } from '../icons'

export type Etapa = 'arquivo' | 'colunas' | 'conferir' | 'pronto'
const ORDER: Etapa[] = ['arquivo', 'colunas', 'conferir', 'pronto']
const LABEL: Record<Etapa, string> = { arquivo: 'Arquivo', colunas: 'Colunas', conferir: 'Conferir', pronto: 'Pronto' }

/** Arquivo → Colunas (só CSV/Excel) → Conferir → Pronto. No celular vira 4 traços com o nome embaixo. */
export function Etapas({ current, skippedColumns }: { current: Etapa; skippedColumns: boolean }) {
  const at = ORDER.indexOf(current)
  return (
    <ol aria-label="Etapas da importação" className="grid grid-cols-4 gap-2 md:flex md:items-center md:gap-3 md:rounded-3xl md:bg-card md:px-5 md:py-3 md:shadow-[var(--shadow-soft)]">
      {ORDER.map((e, i) => {
        const done = i < at
        const now = i === at
        const note = e === 'colunas' ? (skippedColumns && done ? 'pulou' : 'só CSV/Excel') : null
        return (
          <li key={e} aria-current={now ? 'step' : undefined} className="flex min-w-0 flex-col gap-1 md:flex-1 md:flex-row md:items-center md:gap-2">
            <span aria-hidden="true" className={`h-1.5 rounded-full md:hidden ${done ? 'bg-ok' : now ? 'bg-brand' : 'bg-line'}`} />
            <span aria-hidden="true" className={`hidden size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold md:flex ${done ? 'bg-ok-bg text-ok' : now ? 'bg-brand text-brand-ink' : 'bg-card2 text-muted'}`}>
              {done ? <Icon name="check" size={16} /> : i + 1}
            </span>
            <span className={`min-w-0 text-xs leading-tight md:text-sm ${now ? 'font-bold text-ink' : done ? 'font-semibold text-ink' : 'text-muted'}`}>
              {LABEL[e]}
              {note && <span className="block text-[0.7rem] font-normal text-muted md:ml-1 md:inline">({note})</span>}
              <span className="sr-only">{done ? ' (feito)' : now ? ' (agora)' : ''}</span>
            </span>
            {i < ORDER.length - 1 && <span aria-hidden="true" className="hidden h-px min-w-6 flex-1 bg-line md:block" />}
          </li>
        )
      })}
    </ol>
  )
}
