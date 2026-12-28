import { Money } from '../Money'
import { useState } from 'react'
import { Card, DetailsToggle } from '../ui'
import type { Cents } from '../../lib/money'

/** Saldo previsto para o fim do mês (estimativa). */
export function SaldoPrevisto({ balance, expectedIncome, bills, invoices, projected, monthName }: {
  balance: Cents; expectedIncome: Cents; bills: Cents; invoices: Cents; projected: Cents; monthName: string
}) {
  const [open, setOpen] = useState(false)
  const line = (label: string, cents: Cents, sign: '+' | '−' | '') => (
    <li className="flex justify-between gap-2 py-1.5">
      <span className="text-muted">{label}</span>
      <span className="whitespace-nowrap font-semibold"><span aria-hidden="true">{sign} </span><Money cents={cents} /></span>
    </li>
  )
  return (
    <Card aria-labelledby="saldo-previsto" className="rise flex flex-col gap-2">
      <h2 id="saldo-previsto" className="text-sm font-semibold text-muted">Saldo previsto para o fim do mês</h2>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={projected < 0 ? 'text-bad' : ''}><Money cents={projected} size="lg" /></p>
        <DetailsToggle open={open} onToggle={() => setOpen(!open)} what="do saldo previsto" controls="saldo-previsto-detalhes" />
      </div>
      {open && <div id="saldo-previsto-detalhes" className="flex flex-col gap-2">
      <p className="text-xs text-muted">Estimativa para o fim de {monthName.toLowerCase()}, com base na sua média de receitas.</p>
      <ul className="divide-y divide-line text-sm">
        {line('Saldo hoje (corrente + dinheiro)', balance, '')}
        {line('Receita que ainda costuma entrar', expectedIncome, '+')}
        {line('Contas até o fim do mês', bills, '−')}
        {line('Faturas que vencem no mês', invoices, '−')}
      </ul>
      </div>}
    </Card>
  )
}
