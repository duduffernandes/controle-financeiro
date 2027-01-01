import { useId, useState, type ButtonHTMLAttributes, type ElementType, type InputHTMLAttributes, type ReactNode } from 'react'
import { Icon, type IconName } from './icons'
import type { IndicatorKind } from '../domain/indicators'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-brand-ink shadow-sm hover:brightness-110',
  secondary: 'bg-card2 text-ink hover:brightness-95 dark:hover:brightness-125',
  ghost: 'border-2 border-line text-ink hover:bg-card2',
  danger: 'bg-bad text-white hover:brightness-110 dark:text-paper',
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 font-semibold transition active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    />
  )
}

export function Field({
  label,
  hint,
  error,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string | null }) {
  const id = useId()
  const hintId = `${id}-hint`
  const errId = `${id}-err`
  const describedBy = [hint ? hintId : null, error ? errId : null].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink placeholder:text-muted"
        {...props}
      />
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ok' | 'bad'; children: ReactNode }) {
  const tones = {
    info: ['bg-card2 text-ink', 'info', 'text-brand'],
    warn: ['bg-warn-bg text-ink', 'risk', 'text-warn'],
    ok: ['bg-ok-bg text-ink', 'check', 'text-ok'],
    bad: ['bg-bad-bg text-ink', 'danger', 'text-bad'],
  } as const
  const [cls, icon, iconCls] = tones[tone]
  return (
    <div className={`flex gap-3 rounded-2xl p-3 text-sm ${cls}`}>
      <Icon name={icon} size={20} className={`mt-0.5 ${iconCls}`} />
      <div className="min-w-0 grow">{children}</div>
    </div>
  )
}

/** Cartão branco de cantos arredondados (base de quase tudo no visual Céu). */
export function Card({ children, className = '', as: As = 'section', ...rest }: {
  children: ReactNode; className?: string; as?: ElementType; [k: string]: unknown
}) {
  return <As className={`rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] ${className}`} {...rest}>{children}</As>
}

const PILL: Record<IndicatorKind, [IconName, string]> = {
  up_bad: ['up', 'bg-bad-bg text-bad'],
  down_good: ['down', 'bg-ok-bg text-ok'],
  up_good: ['up', 'bg-ok-bg text-ok'],
  down_bad: ['down', 'bg-bad-bg text-bad'],
  equal: ['equal', 'bg-neutral-bg text-muted'],
  risk: ['risk', 'bg-warn-bg text-warn'],
  danger: ['danger', 'bg-bad-bg text-bad'],
  paid: ['check', 'bg-ok-bg text-ok'],
}

/** Selo de evento: ícone + texto, nunca só cor. */
export function Pill({ kind, children, className = '' }: { kind: IndicatorKind; children: ReactNode; className?: string }) {
  const [icon, cls] = PILL[kind]
  return (
    <span data-kind={kind} className={`inline-flex items-center gap-1 rounded-full py-1 pl-1.5 pr-2.5 text-xs font-bold ${cls} ${className}`}>
      <Icon name={icon} size={14} strokeWidth={2.6} />{children}
    </span>
  )
}

export function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section aria-labelledby={id} className="rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
      <h2 id={id} className="mb-3 text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  )
}

export function FullScreenMessage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </main>
  )
}

/** Botão "Ver detalhes" / "Esconder detalhes" de um cartão resumido. */
export function DetailsToggle({ open, onToggle, what, controls }: { open: boolean; onToggle: () => void; what: string; controls: string }) {
  return (
    <button type="button" aria-expanded={open} aria-controls={controls} onClick={onToggle}
      aria-label={`${open ? 'Esconder' : 'Ver'} detalhes ${what}`}
      className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full bg-card2 px-4 text-sm font-semibold text-ink active:scale-[.97]">
      {open ? 'Esconder detalhes' : 'Ver detalhes'}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"
        aria-hidden="true" className={open ? 'rotate-180' : ''}><path d="m6 9 6 6 6-6" /></svg>
    </button>
  )
}

/** Esqueleto enquanto os números carregam: caixas cinzas no lugar dos cartões, com o aviso para leitor de tela. */
export function Esqueleto({ linhas = 3, texto = 'Carregando seus números…' }: { linhas?: number; texto?: string }) {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">{texto}</span>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} aria-hidden="true" className="esqueleto flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
          <span className="h-3 w-1/3 rounded-full bg-neutral-bg" />
          <span className="h-7 w-1/2 rounded-full bg-neutral-bg" />
          <span className="h-3 w-2/3 rounded-full bg-neutral-bg" />
        </div>
      ))}
    </div>
  )
}

/** Botão ⓘ: guarda um texto explicativo longo, que só aparece quando a pessoa toca. */
export function Info({ children, sobre }: { children: ReactNode; sobre: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-brand">
        <Icon name="info" size={18} />
        <span>{open ? 'Esconder explicação' : 'Como funciona'}</span>
        <span className="sr-only"> {sobre}</span>
      </button>
      {open && <span id={id} className="block rounded-2xl bg-card2 px-3 py-2 text-sm text-ink">{children}</span>}
    </span>
  )
}

/**
 * "Quem vê o quê" no fim das telas (02/01/27): uma linha curta SEMPRE visível ("Quem vê o quê: só você vê ›");
 * tocar abre o texto completo. Nunca esconde a informação (regra de privacidade), só encurta.
 */
export function QuemVe({ resumo, children }: { resumo: string; children: ReactNode }) {
  return (
    <details className="group rounded-3xl bg-card px-4 py-1 text-sm text-muted shadow-[var(--shadow-soft)]">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <Icon name="eye" size={16} className="shrink-0" />
        <span className="min-w-0 flex-1"><strong className="text-ink">Quem vê o quê:</strong> {resumo}</span>
        <span aria-hidden="true" className="text-brand transition-transform group-open:rotate-90">›</span>
      </summary>
      <p className="pb-3 pl-6">{children}</p>
    </details>
  )
}

/**
 * Aviso de "vazio" igual em todo o app (02/01/27): ícone, frase curta e, quando houver, o próximo passo.
 */
export function Vazio({ icon = 'info', children, action }: { icon?: IconName; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-1 text-sm">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-card2 text-muted"><Icon name={icon} size={18} /></span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1 pt-2 text-muted">
        <p>{children}</p>
        {action}
      </div>
    </div>
  )
}

/** Link do próximo passo dentro de um `Vazio`. */
export const vazioLink = 'inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline'
