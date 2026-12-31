import type { ReactNode } from 'react'

/** Chave liga/desliga (checkbox com role="switch"), área de toque de 44 px. */
export function Switch({ label, hint, checked, disabled = false, onChange }: {
  label: ReactNode; hint?: ReactNode; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void
}) {
  return (
    <label className={`flex min-h-14 items-center justify-between gap-4 py-2 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <span className="min-w-0">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <span className="relative flex h-11 w-14 shrink-0 items-center justify-center">
        <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0 disabled:cursor-not-allowed" />
        <span aria-hidden="true" className="h-7 w-12 rounded-full bg-line peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand" />
        <span aria-hidden="true" className="absolute left-2 h-5 w-5 rounded-full bg-white shadow peer-checked:translate-x-5" />
      </span>
    </label>
  )
}

/** Grupo de opções em pílulas (tema, letra). */
export function Choice<T extends string>({ legend, name, options, value, onChange }: {
  legend: ReactNode; name: string; options: readonly { value: T; label: string }[]; value: T; onChange: (v: T) => void
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1 text-sm text-muted">{legend}</legend>
      <div className="grid gap-1 rounded-full bg-card2 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <label key={o.value} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-full px-2 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand ${value === o.value ? 'bg-brand text-brand-ink' : 'text-muted'}`}>
            <input type="radio" name={name} className="sr-only" value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
