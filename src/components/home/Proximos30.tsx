import { Link } from 'react-router'
import type { Upcoming } from '../../domain/dashboard'
import { Icon } from '../icons'
import { Money } from '../Money'
import { Card, Pill } from '../ui'

const MES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)

/** Próximos 30 dias: contas e faturas numa lista só, com o dia em destaque. */
export function Proximos30({ items, today }: { items: Upcoming[]; today: string }) {
  // Atrasadas num bloco próprio, no topo; depois o que ainda vai vencer
  const late = items.filter((u) => u.state === 'overdue')
  const next = items.filter((u) => u.state !== 'overdue')
  const groups: [string, Upcoming[]][] = [['Atrasadas', late], ['A vencer', next]]
  const row = (u: Upcoming) => {
    const n = days(today, u.date)
    return (
      <li key={u.key}>
        <Link to={u.kind === 'bill' ? '/planejar?aba=contas' : '/contas'}
          className="flex min-h-14 items-center gap-3 rounded-2xl px-2 py-1.5 hover:bg-card2">
          <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-card2 leading-none">
            <span className="text-lg font-extrabold">{u.date.slice(8, 10)}</span>
            <span className="text-[0.65rem] font-bold text-muted">{MES[Number(u.date.slice(5, 7)) - 1]}</span>
          </span>
          <span className="min-w-0 grow">
            <span className="flex min-w-0 items-center gap-1.5 font-semibold">
              <Icon name={u.kind === 'bill' ? 'receipt' : 'card'} size={16} className="shrink-0 text-muted" /><span className="truncate">{u.title}</span>
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
              {u.subtitle}
              {u.state === 'overdue' && <Pill kind="danger">Atrasada</Pill>}
              {u.state === 'today' && <Pill kind="risk">Vence hoje</Pill>}
              {u.state === 'soon' && <Pill kind="risk">Em {n} {n === 1 ? 'dia' : 'dias'}</Pill>}
            </span>
          </span>
          <Money cents={u.amount} className="shrink-0 font-bold" />
        </Link>
      </li>
    )
  }
  return (
    <Card aria-labelledby="proximos-30" className="rise flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="proximos-30" className="text-lg font-bold">Próximos 30 dias</h2>
        <Link to="/planejar?aba=contas" className="text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver contas</Link>
      </div>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted"><Icon name="check" size={18} className="text-ok" /> Nada para pagar nos próximos 30 dias.</p>
      ) : (
        <>
          {groups.map(([title, list]) => list.length > 0 && (
            <div key={title} className="flex flex-col gap-1">
              {late.length > 0 && <h3 className={`px-2 text-xs font-bold uppercase tracking-wide ${title === 'Atrasadas' ? 'text-bad' : 'text-muted'}`}>{title}</h3>}
              <ul className="flex flex-col gap-1">{list.map(row)}</ul>
            </div>
          ))}
        </>
      )}
    </Card>
  )
}
