import { Money } from '../Money'
import { useState } from 'react'
import { Link } from 'react-router'
import { Card, DetailsToggle } from '../ui'
import { Delta } from '../charts'
import { Icon } from '../icons'
import type { VsAverage } from '../../domain/dashboard'
import type { Cents } from '../../lib/money'

/** Saldo previsto para o fim do mês (mês atual, estimativa) ou saldo no fim do mês (mês passado, real). */
export function SaldoPrevisto({ balance, expectedIncome, bills, invoices, projected, monthName, endDay, vs, isCurrent, usesPlans = false, repeating = 0, alwaysOpen = false }: {
  balance: Cents; expectedIncome: Cents; bills: Cents; invoices: Cents; projected: Cents; monthName: string
  /** "31/12" */
  endDay: string
  vs: VsAverage
  isCurrent: boolean
  /** A receita vem das entradas previstas (Planejar → Entradas), não da média */
  usesPlans?: boolean
  /** Sem entrada cadastrada: quantas entradas que se repetem entraram na conta */
  repeating?: number
  /** Dentro da janela "Ver detalhes": já aberto, sem o botão */
  alwaysOpen?: boolean
}) {
  const [opened, setOpen] = useState(false)
  const open = alwaysOpen || opened
  const line = (label: string, cents: Cents, sign: '+' | '−' | '') => (
    <li className="flex justify-between gap-2 py-1.5">
      <span className="text-muted">{label}</span>
      <span className="whitespace-nowrap font-semibold"><span aria-hidden="true">{sign} </span><Money cents={cents} /></span>
    </li>
  )
  return (
    <Card aria-labelledby="saldo-previsto" className={`flex min-w-0 flex-col gap-2 ${open && !alwaysOpen ? 'col-span-2' : ''}`}>
      <h2 id="saldo-previsto" className="flex items-center gap-2 text-sm font-semibold text-muted">
        <Icon name="calendar" size={18} className="shrink-0 text-brand" />{isCurrent ? `Previsto para ${endDay}` : 'Saldo no fim do mês'}
      </h2>
      <p className={`leading-none ${projected < 0 ? 'text-bad' : ''}`}><Money cents={projected} size="tile" /></p>
      <p className="text-sm text-muted">{isCurrent ? 'Estimativa do saldo no fim do mês' : `Saldo real em ${endDay}`}</p>
      <p><Delta vs={vs} goodWhen="up" compact /></p>
      {isCurrent && !alwaysOpen && <DetailsToggle open={open} onToggle={() => setOpen(!open)} what="do saldo previsto" controls="saldo-previsto-detalhes" />}
      {isCurrent && open && <div id="saldo-previsto-detalhes" className="flex flex-col gap-2">
      <p className="text-xs text-muted">
        Estimativa para o fim de {monthName.toLowerCase()}, {usesPlans ? 'com as suas entradas previstas.'
          : repeating > 0 ? `com ${repeating === 1 ? 'a entrada que se repete' : `as ${repeating} entradas que se repetem`} todo mês (resgates, transferências e reembolsos ficam fora).`
            : 'sem entradas: nenhuma se repete todo mês ainda.'}{' '}
        <Link to="/planejar?aba=entradas" className="font-semibold text-brand underline-offset-2 hover:underline">{usesPlans ? 'Ver entradas' : 'Cadastrar entradas previstas'}</Link>
      </p>
      {vs.average !== null && <p className="text-xs text-muted">Média do saldo no fim dos {vs.periods} {vs.periods === 1 ? 'mês anterior' : 'meses anteriores'} com dados: <Money cents={vs.average} />.</p>}
      <ul className="divide-y divide-line text-sm">
        {line('Saldo hoje (conta corrente)', balance, '')}
        {line(usesPlans ? 'Entradas previstas que faltam' : 'Entradas que se repetem e faltam', expectedIncome, '+')}
        {line('Contas até o fim do mês', bills, '−')}
        {line('Faturas que vencem no mês', invoices, '−')}
      </ul>
      </div>}
    </Card>
  )
}
