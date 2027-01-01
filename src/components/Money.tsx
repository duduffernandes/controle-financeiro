import { formatCents, type Cents } from '../lib/money'
import { usePrefs } from '../lib/PrefsContext'

/**
 * Valor em reais. Respeita "ocultar valores". `signed` mostra + / − e cor,
 * sempre acompanhados de texto (nunca só cor).
 */
const SIZES = { hero: ['text-5xl', 'text-xl'], lg: ['text-3xl', 'text-base'], tile: ['text-2xl sm:text-3xl', 'text-sm'], md: ['text-xl', 'text-sm'] } as const

export function Money({ cents, signed = false, className = '', size }: { cents: Cents; signed?: boolean; className?: string; size?: keyof typeof SIZES }) {
  const { prefs } = usePrefs()
  if (prefs.hideValues) {
    return <span className={`num ${className}`} aria-label="valor oculto">R$ •••</span>
  }
  const text = formatCents(Math.abs(cents))
  if (size && !signed) {
    // Número grande em negrito, "R$" e centavos menores (estilo do visual Céu)
    const [big, small] = SIZES[size]
    const m = /^(R\$)\s?(.*?)(,\d{2})$/.exec(text)
    if (m) {
      return (
        <span className={`num whitespace-nowrap font-extrabold tracking-tight ${className}`}>
          <span className={`${small} font-semibold`}>{cents < 0 ? '-' : ''}{m[1]} </span>
          <span className={big}>{m[2]}</span><span className={`${small} font-semibold`}>{m[3]}</span>
        </span>
      )
    }
  }
  if (!signed) return <span className={`num ${className}`}>{cents < 0 ? `-${text}` : text}</span>
  const positive = cents > 0
  return (
    <span className={`num ${positive ? 'text-ok' : cents < 0 ? 'text-ink' : 'text-muted'} ${className}`}>
      <span aria-hidden="true">{positive ? '+ ' : cents < 0 ? '− ' : ''}</span>
      <span className="sr-only">{positive ? 'entrada de ' : cents < 0 ? 'saída de ' : ''}</span>
      {text}
    </span>
  )
}

/** `square`: quadradinho igual ao sino e à engrenagem do topo do celular (só o ícone). */
export function HideValuesButton({ square = false }: { square?: boolean } = {}) {
  const { prefs, setPrefs } = usePrefs()
  return (
    <button
      type="button"
      onClick={() => setPrefs({ hideValues: !prefs.hideValues })}
      aria-pressed={prefs.hideValues}
      aria-label={square ? (prefs.hideValues ? 'Mostrar valores' : 'Ocultar valores') : undefined}
      className={square ? 'flex h-11 w-11 items-center justify-center rounded-2xl bg-card text-ink transition hover:bg-card2 active:scale-[.95]' : 'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-ink hover:bg-card'}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8">
        {prefs.hideValues ? (
          <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.6 6.6C4.4 8 2.8 10.2 2 12c1 2.5 5 7 10 7 1.7 0 3.2-.5 4.6-1.2" />
        ) : (
          <><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" /><circle cx="12" cy="12" r="3" /></>
        )}
      </svg>
      {!square && <span className="sr-only sm:not-sr-only">{prefs.hideValues ? 'Mostrar valores' : 'Ocultar valores'}</span>}
    </button>
  )
}
