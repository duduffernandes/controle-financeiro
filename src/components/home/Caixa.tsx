import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Fit } from '../Fit'
import { useMedia } from '../../lib/useMedia'
import { Link } from 'react-router'
import type { TargetBar } from '../../domain/targetBar'
import type { Cents } from '../../lib/money'
import { Carrossel, type Slide } from '../Carrossel'
import { Icon, type IconName } from '../icons'
import { Sheet } from '../layout/Sheet'
import { Money } from '../Money'

/**
 * Uma linha do Início: título, link "Ver …" para a tela completa e as caixas (3 por vez no computador grande,
 * 2 no médio, 1 por vez no celular, com os nomes clicáveis embaixo).
 */
export function LinhaInicio({ id, title, link, slides, label }: { id: string; title: string; link?: { to: string; text: string }; slides: Slide[]; label?: string }) {
  if (slides.length === 0) return null
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id={id} className="text-lg font-bold">{title}</h2>
        {link && (
          <Link to={link.to} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline">
            {link.text} ›
          </Link>
        )}
      </div>
      <Carrossel label={label ?? `Caixas de ${title}`} slides={slides} cols={3} inner />
    </section>
  )
}

/** Caixa do Início: ícone + título, selo à direita, conteúdo e "Ver detalhes ›" (abre uma janela com tudo). */
export function Caixa({ id, icon, title, badge, children, details, detailsTitle, footer }: {
  id: string; icon: IconName; title: string; badge?: ReactNode; children: ReactNode
  /** Conteúdo da janela "Ver detalhes" */
  details?: ReactNode
  detailsTitle?: string
  /** Link no rodapé no lugar de "Ver detalhes" */
  footer?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <section aria-labelledby={id} className="flex min-h-full min-w-0 flex-1 flex-col gap-4 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] md:p-5">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <h3 id={id} className="flex min-h-7 min-w-0 items-center gap-2 text-sm font-semibold text-muted">
          <Icon name={icon} size={18} className="shrink-0 text-brand" /><span className="min-w-0 break-words">{title}</span>
        </h3>
        {badge && <span className="ml-auto max-w-full shrink-0">{badge}</span>}
      </div>
      {children}
      {(details || footer) && (
        <div className="mt-auto">
          {footer ?? (
            <button type="button" onClick={() => setOpen(true)}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline">
              Ver detalhes<span className="sr-only"> de {title}</span> ›
            </button>
          )}
        </div>
      )}
      {details && <Sheet open={open} onClose={() => setOpen(false)} title={detailsTitle ?? title}>{details}</Sheet>}
    </section>
  )
}

const TONES = {
  ok: 'bg-ok-bg', bad: 'bg-bad-bg', warn: 'bg-warn-bg', plain: 'bg-card2',
} as const
const TEXT = { ok: 'text-ok', bad: 'text-bad', warn: 'text-warn', plain: 'text-ink' } as const

/** Bloquinho com rótulo pequeno e valor (Entradas, Livre após faturas, Fecha…). */
export function Bloco({ label, cents, text, tone = 'plain', icon, to }: {
  label: string; cents?: Cents; text?: ReactNode; tone?: keyof typeof TONES; icon?: IconName; to?: string
}) {
  const body = (
    <>
      <span className="flex items-start gap-1 text-xs leading-tight text-muted">{icon && <Icon name={icon} size={13} className="mt-px shrink-0" />}{label}</span>
      <Fit className={`num text-[clamp(0.75rem,10.5cqi,1rem)] font-bold ${TEXT[tone]}`}>{cents !== undefined ? <Money cents={cents} /> : text}</Fit>
    </>
  )
  const cls = `@container flex min-w-0 flex-col justify-start gap-1 rounded-2xl px-3 py-2.5 ${TONES[tone]}`
  return to ? <Link to={to} className={`${cls} transition hover:brightness-95`}>{body}</Link> : <div className={cls}>{body}</div>
}

const BAR = { ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad' } as const
const MARK = { media: 'Média', max: 'Máx', novoMax: 'Novo máx' } as const

/** Barra única com alvo que anda (verde até a média, laranja até o máximo, vermelho = novo máximo). */
export function BarraAlvo({ bar, label }: { bar: TargetBar; label: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div role="img" aria-label={`${label}${bar.mark ? `: ${bar.tone === 'ok' ? 'abaixo da média' : bar.tone === 'warn' ? 'acima da média, abaixo do máximo' : 'novo máximo'}` : ''}`}
        className="relative h-2.5 rounded-full bg-card2">
        <span className={`absolute inset-y-0 left-0 rounded-full ${BAR[bar.tone]}`} style={{ width: `${bar.fillPct}%` }} />
        {bar.mark && <span aria-hidden="true" className={`absolute -top-1.5 h-5 w-0.5 rounded ${BAR[bar.tone]}`} style={{ left: `calc(${bar.markPct}% - 1px)` }} />}
      </div>
      {bar.mark && bar.markCents !== null && (
        <p className={`text-right text-xs font-bold ${TEXT[bar.tone]}`}>{MARK[bar.mark]} <Money cents={bar.markCents} /></p>
      )}
    </div>
  )
}

/** Valor grande das caixas (R$ pequeno, reais grandes, centavos pequenos). */
export function Valor({ cents, tone }: { cents: Cents; tone?: 'bad' | 'ok' | undefined }) {
  return <p className={`leading-none ${tone ? TEXT[tone] : ''}`}><Money cents={cents} size="tile" /></p>
}

/**
 * Lista que se ajusta à altura da linha (computador): mostra só as linhas que cabem ao lado das outras caixas,
 * nunca menos de `min` nem mais de `max`; quem chama mostra o resto em "+N". No celular (uma caixa por vez) mostra `max`.
 * Cada linha da lista leva `data-fit-row`.
 */
export function FitArea({ total, min = 3, max = 6, rowRem, moreRem = 1.75, children }: {
  total: number; min?: number; max?: number
  /** Altura aproximada de uma linha (com o espaço entre elas), usada até a primeira medição */
  rowRem: number; moreRem?: number
  children: (n: number) => ReactNode
}) {
  const wide = useMedia('(min-width: 768px)')
  const ref = useRef<HTMLDivElement>(null)
  const most = Math.min(total, max)
  const [n, setN] = useState(most)
  useLayoutEffect(() => {
    const el = ref.current
    if (!wide || !el) { setN(most); return }
    const calc = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      const rows = el.querySelectorAll<HTMLElement>('[data-fit-row]')
      const [r0, r1] = [rows[0], rows[1]]
      const row = r0 && r1 ? r1.offsetTop - r0.offsetTop : r0 ? r0.offsetHeight : rowRem * rem
      const fitAll = Math.floor(el.clientHeight / row)
      const fit = fitAll >= total ? total : Math.floor((el.clientHeight - moreRem * rem) / row)
      setN(Math.min(most, Math.max(Math.min(min, total), fit)))
    }
    calc()
    const ro = new ResizeObserver(calc)
    ro.observe(el)
    return () => ro.disconnect()
  }, [wide, total, most, min, rowRem, moreRem])
  if (!wide) return <>{children(most)}</>
  const least = Math.min(min, total)
  return (
    <div ref={ref} className="relative flex-1" style={{ minHeight: `${least * rowRem + (total > least ? moreRem : 0)}rem` }}>
      <div className="absolute inset-x-0 top-0">{children(n)}</div>
    </div>
  )
}
