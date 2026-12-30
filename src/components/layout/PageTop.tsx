import type { ReactNode } from 'react'

/** Topo das telas: título, subtítulo e controles (mês, Meu/Casa, média). No celular os controles descem. */
export function PageTop({ title, subtitle, controls }: { title: string; subtitle?: ReactNode; controls?: ReactNode }) {
  return (
    <header className="flex min-w-0 flex-col gap-3 md:flex-row md:items-center md:justify-between md:rounded-3xl md:bg-card md:px-5 md:py-4 md:shadow-[var(--shadow-soft)]">
      <div className="min-w-0">
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      </div>
      {controls && <div className="flex min-w-0 flex-wrap items-center gap-2">{controls}</div>}
    </header>
  )
}
