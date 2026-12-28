import type { ReactNode } from 'react'

export type PlanScope = 'personal' | 'household'

export const selectClass = 'min-h-11 w-full rounded-lg border border-line bg-card px-3 text-base text-ink'

export function ScopeSwitch({ value, onChange, otherName }: { value: PlanScope; onChange: (v: PlanScope) => void; otherName: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div role="radiogroup" aria-label="Meu ou Casa" className="inline-flex w-fit rounded-3xl bg-card shadow-[var(--shadow-soft)]">
        {([['personal', 'Meu'], ['household', 'Casa']] as const).map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
            className={`min-h-11 px-4 first:rounded-l-lg last:rounded-r-lg ${value === v ? 'bg-brand text-brand-ink' : ''}`}>{label}</button>
        ))}
      </div>
      <p className="text-sm text-muted">
        {value === 'personal' ? `Só você vê (e quem você liberou em Ajustes). ${otherName} não vê.` : `Visível e editável pelos dois.`}
      </p>
    </div>
  )
}

/** Barra de progresso com texto (nunca só cor). */
export function Progress({ pct, tone = 'brand', label }: { pct: number; tone?: 'brand' | 'warn' | 'bad' | 'ok'; label: string }) {
  const colors = { brand: 'bg-brand', warn: 'bg-warn', bad: 'bg-bad', ok: 'bg-ok' }
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(pct, 100))}
      className="h-2.5 w-full overflow-hidden rounded-full bg-line">
      <div className={`h-full ${colors[tone]}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  )
}

export function Card({ children }: { children: ReactNode }) {
  return <li className="flex min-w-0 flex-col gap-2 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4">{children}</li>
}
