import { Link } from 'react-router'
import type { Notice } from '../../domain/notices'
import { Icon } from '../icons'
import { Money } from '../Money'
import { NOTICE_BG, NOTICE_FG, NOTICE_ICON, useNotices } from '../Avisos'

const SHOW = 4

/** Caixa de Alertas do topo do Início (não pode ser escondida). Clicar num alerta marca como visto. */
export function Alertas() {
  const { all, fresh, loading, markSeen } = useNotices()
  if (loading || all.length === 0) return null
  const shown = fresh.slice(0, SHOW)
  const rest = all.length - shown.length
  const label = (n: Notice) => {
    const i = n.title.indexOf(':')
    return i > 0 ? <><strong>{n.title.slice(0, i + 1)}</strong>{n.title.slice(i + 1)}</> : <strong>{n.title}</strong>
  }
  return (
    <section aria-labelledby="alertas-inicio" className="flex flex-col gap-2 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="alertas-inicio" className="flex items-center gap-2 font-bold">
          <Icon name="bell" size={18} className="text-warn" />Alertas · {fresh.length === 0 ? 'nenhum novo' : `${fresh.length} ${fresh.length === 1 ? 'novo' : 'novos'}`}
        </h2>
        <span className="text-xs text-muted">{rest > 0 ? `+${rest} no sino · ` : ''}clique num alerta para marcar como visto</span>
      </div>
      {shown.length > 0 && (
        <ul className="grid gap-2 lg:grid-cols-2">
          {shown.map((n, i) => (
            <li key={n.key} className={i >= 2 ? 'hidden lg:block' : ''}>
              <Link to={n.href} onClick={() => markSeen([n])}
                className={`flex min-h-11 items-center gap-2 rounded-2xl px-3 py-2 text-sm ${NOTICE_BG[n.tone]}`}>
                <Icon name={NOTICE_ICON[n.tone]} size={16} className={`shrink-0 ${NOTICE_FG[n.tone]}`} />
                <span className="min-w-0 flex-1">{label(n)}{n.missing !== undefined && <> · faltam <Money cents={n.missing} /></>}{n.freed !== undefined && <> sobram <Money cents={n.freed} /> por mês</>}</span>
                <span aria-hidden="true" className="shrink-0 font-semibold text-brand">Ver ›</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
