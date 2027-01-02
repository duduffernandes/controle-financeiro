import type { ReactNode } from 'react'
import { Icon, type IconName } from '../icons'
import { panel } from '../plan/parts'

export type SecaoTone = 'warn' | 'ok' | 'muted'

const TONE: Record<SecaoTone, { bar: string; chip: string; icon: string }> = {
  warn: { bar: 'border-l-warn', chip: 'bg-warn-bg text-warn', icon: 'text-warn' },
  ok: { bar: 'border-l-ok', chip: 'bg-ok-bg text-ok', icon: 'text-ok' },
  muted: { bar: 'border-l-line', chip: 'bg-card2 text-muted', icon: 'text-muted' },
}

/** Faixa colorida à esquerda de cada linha (a cor nunca vem sozinha: o título da seção tem ícone e texto). */
export const faixa = (tone: SecaoTone) => `border-l-4 ${TONE[tone].bar}`

/** Uma seção do Conferir: título com ícone e número, ações à direita, conteúdo. */
export function Secao({ id, tone, icon, title, count, right, children }: {
  id: string; tone: SecaoTone; icon: IconName; title: string; count: string; right?: ReactNode; children: ReactNode
}) {
  return (
    <section aria-labelledby={`${id}-titulo`} id={id} className={`${panel} scroll-mt-4 p-0 md:p-0`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3">
        <h2 id={`${id}-titulo`} tabIndex={-1} className="flex items-center gap-2 text-base font-extrabold outline-none focus-visible:ring-2 focus-visible:ring-brand">
          <Icon name={icon} size={18} className={TONE[tone].icon} />{title}
        </h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${TONE[tone].chip}`}>{count}</span>
        {right && <div className="ml-auto flex flex-wrap items-center gap-1">{right}</div>}
      </div>
      {children}
    </section>
  )
}

export interface AcaoDuvida { key: string; label: string; primary?: boolean }

/** Cartão de uma dúvida: o caso, a explicação e os botões. Depois de respondida mostra a escolha e "Mudar". */
export function CartaoDuvida({ title, children, actions, chosen, onChoose, later = true }: {
  title: ReactNode; children?: ReactNode; actions: AcaoDuvida[]; chosen: string | null
  onChoose: (key: string | null) => void; later?: boolean
}) {
  const picked = actions.find((a) => a.key === chosen)
  return (
    <li className={`flex flex-col gap-2 rounded-2xl border border-line ${faixa('warn')} bg-card p-3`}>
      <p className="font-bold">{title}</p>
      {children && <div className="text-sm text-muted">{children}</div>}
      {chosen ? (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="inline-flex items-center gap-1 rounded-full bg-ok-bg px-2.5 py-1 font-semibold text-ok">
            <Icon name="check" size={14} />{chosen === 'later' ? 'Fica para depois' : picked?.label}
          </span>
          <button type="button" className="min-h-11 px-2 font-semibold text-brand" onClick={() => onChoose(null)}>Mudar</button>
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {actions.map((a) => (
            <button key={a.key} type="button" onClick={() => onChoose(a.key)}
              className={`min-h-11 rounded-full px-4 text-sm font-semibold ${a.primary ? 'bg-brand text-brand-ink' : 'bg-card2 text-ink'}`}>{a.label}</button>
          ))}
          {later && <button type="button" className="min-h-11 px-2 text-sm font-semibold text-brand" onClick={() => onChoose('later')}>Decidir depois</button>}
        </div>
      )}
    </li>
  )
}

/** Botão pequeno de texto (Marcar todos, Recolher...) */
export const linkBtn = 'inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand'
