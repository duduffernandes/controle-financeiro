import type { ReactNode } from 'react'
import { Lion } from './Lion'

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-6 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="flex h-24 w-24 items-center justify-center rounded-[2rem] bg-card shadow-[var(--shadow-soft)]">
          <Lion size={72} decorative />
        </span>
        <p className="text-sm leading-tight text-muted">
          Controle Financeiro
          <br />
          <span className="font-bold text-ink">Fernandes Wanderley</span>
        </p>
      </div>
      <div className="rounded-3xl bg-card p-5 shadow-[var(--shadow-soft)]">
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </div>
    </main>
  )
}
