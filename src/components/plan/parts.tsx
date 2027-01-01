import type { ReactNode } from 'react'
import { Fit } from '../Fit'
import { Icon } from '../icons'

/** Peças da tela Planejamento (redesenho): caixas, números em destaque, selos e barra com a marca de hoje. */
export const panel = 'flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] md:p-5'

export type Tone = 'ok' | 'bad' | 'warn' | 'info'

const BG: Record<Tone, string> = { ok: 'bg-ok-bg', bad: 'bg-bad-bg', warn: 'bg-warn-bg', info: 'bg-card2' }
const FG: Record<Tone, string> = { ok: 'text-ok', bad: 'text-bad', warn: 'text-warn', info: 'text-brand' }

/** Número em destaque dentro de um `<dl>`. */
export function Tile({ label, tone, children }: { label: string; tone?: Tone | undefined; children: ReactNode }) {
  return (
    <div className={`min-w-0 rounded-2xl px-3 py-2 ${tone ? BG[tone] : 'bg-card2'}`}>
      <dt className={`text-xs font-semibold ${tone && tone !== 'info' ? FG[tone] : 'text-muted'}`}>{label}</dt>
      <dd className={`num text-lg font-bold ${tone && tone !== 'info' ? FG[tone] : ''}`}><Fit>{children}</Fit></dd>
    </div>
  )
}

export function Tiles({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">{children}</dl>
}

/** Selo curto ("novo", "atrasada", "no ritmo"). Sempre com texto, nunca só cor. */
export function Badge({ tone, children }: { tone?: Tone | 'muted' | undefined; children: ReactNode }) {
  const cls = !tone || tone === 'muted' ? 'bg-card2 text-muted' : `${BG[tone]} ${FG[tone]}`
  return <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${cls}`}>{children}</span>
}

const FILL: Record<'ok' | 'warn' | 'bad' | 'brand', string> = { ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad', brand: 'bg-brand' }

/**
 * Barra com a parte usada e, opcional, uma marca fina de "hoje" (a parte do mês que já passou).
 * Acessível: um `role="img"` com o texto completo.
 */
export function PaceBar({ pct, todayPct, tone, label }: { pct: number; todayPct?: number | null | undefined; tone: keyof typeof FILL; label: string }) {
  return (
    <div role="img" aria-label={label} className="relative h-2.5 w-full rounded-full bg-card2">
      <span className={`absolute inset-y-0 left-0 rounded-full ${FILL[tone]}`} style={{ width: `${Math.min(100, Math.max(pct > 0 ? 2 : 0, pct))}%` }} />
      {todayPct != null && (
        <span aria-hidden="true" className="absolute -top-1.5 h-5 w-0.5 rounded bg-ink" style={{ left: `calc(${Math.min(100, todayPct)}% - 1px)` }} />
      )}
    </div>
  )
}

/** Caixa de resumo com título e ícone. */
export function Panel({ id, title, icon, note, children }: {
  id: string; title: string; icon?: Parameters<typeof Icon>[0]['name']; note?: ReactNode; children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className={panel}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={id} className="flex items-center gap-2 text-base font-bold">{icon && <Icon name={icon} size={18} className="text-muted" />}{title}</h2>
        {note && <span className="text-xs text-muted">{note}</span>}
      </div>
      {children}
    </section>
  )
}
