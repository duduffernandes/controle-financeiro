import { useEffect, useRef } from 'react'

export interface TabItem<T extends string = string> { readonly id: T; readonly label: string; readonly badge?: number }

/** A aba pedida na URL, se existir; senão a padrão. */
export function pickTab<T extends string>(tabs: readonly TabItem<T>[], value: string | null, fallback: T): T {
  return tabs.find((t) => t.id === value)?.id ?? fallback
}

/**
 * Abas de uma seção (pílulas). No computador quebram linha; no celular ficam numa fileira que desliza
 * para o lado e a ativa é trazida para a vista.
 */
export function SectionTabs<T extends string>({ label, tabs, value, onChange }: {
  label: string
  tabs: readonly TabItem<T>[]
  value: T
  onChange: (id: T) => void
}) {
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    active.current?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [value])
  return (
    <nav aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
      {tabs.map((t) => (
        <button key={t.id} ref={t.id === value ? active : undefined} type="button"
          aria-current={t.id === value ? 'page' : undefined}
          onClick={() => onChange(t.id)}
          className={`relative flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold ${t.id === value ? 'bg-brand text-brand-ink shadow-sm' : 'bg-card text-muted hover:text-ink'}`}>
          {t.label}
          {t.badge != null && t.badge > 0 && (
            <>{' '}<span className="sr-only">({t.badge})</span><span aria-hidden="true" className="rounded-full bg-warn px-1.5 text-xs font-bold text-white">{t.badge}</span></>
          )}
        </button>
      ))}
    </nav>
  )
}
