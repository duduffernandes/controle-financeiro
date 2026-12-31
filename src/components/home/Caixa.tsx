import { useState, type ReactNode } from 'react'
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
    <section aria-labelledby={id} className="flex min-h-full min-w-0 flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] md:p-5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h3 id={id} className="flex min-w-0 items-center gap-2 text-sm font-semibold text-muted">
          <Icon name={icon} size={18} className="shrink-0 text-brand" /><span className="truncate">{title}</span>
        </h3>
        {badge && <span className="shrink-0">{badge}</span>}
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
      <span className="flex items-center gap-1 text-xs text-muted">{icon && <Icon name={icon} size={13} className="shrink-0" />}{label}</span>
      <span className={`num whitespace-nowrap text-sm font-bold sm:text-base ${TEXT[tone]}`}>{cents !== undefined ? <Money cents={cents} /> : text}</span>
    </>
  )
  const cls = `flex min-w-0 flex-col gap-0.5 rounded-2xl px-3 py-2 ${TONES[tone]}`
  return to ? <Link to={to} className={`${cls} transition hover:brightness-95`}>{body}</Link> : <div className={cls}>{body}</div>
}

const BAR = { ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad' } as const
const MARK = { media: 'média', max: 'máx', novoMax: 'novo máx' } as const

/** Barra única com alvo que anda (verde até a média, laranja até o máximo, vermelho = novo máximo). */
export function BarraAlvo({ bar, label }: { bar: TargetBar; label: string }) {
  return (
    <div className="flex flex-col gap-1">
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
