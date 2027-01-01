import { Link } from 'react-router'
import type { Cents } from '../../lib/money'
import { monthLabel, monthOf } from '../../lib/months'
import { Delta } from '../charts'
import { Icon } from '../icons'
import { Money } from '../Money'
import { Card, Esqueleto, Notice } from '../ui'
import { useSaldoContas } from './Painel'

/**
 * Saldo do Início, resumido: valor, selo contra a média, livre depois das faturas e previsto para o fim do mês.
 * Os detalhes (gráfico do saldo nos meses do "Comparar com", cada conta, a conta do previsto) ficam na tela Análise.
 */
export function SaldoResumo({ meId, at, isCurrent, bank, available, projected, endDay, showSaldo = true, showPrev, month }: {
  meId: string; at: string; isCurrent: boolean; bank: Cents; available: Cents; projected: Cents
  /** Falso quando a pessoa escondeu "Saldo nas contas" em Personalizar: fica só o previsto */
  showSaldo?: boolean
  /** "31/12" */
  endDay: string
  showPrev: boolean
  month: string
}) {
  const { data, loading } = useSaldoContas(meId, at)
  if (loading) return <Esqueleto linhas={1} />
  if (!data.hasAny) {
    return <Notice>Cadastre suas contas para ver saldo e disponível. <Link to="/contas" className="underline">Cadastrar</Link></Notice>
  }
  const title = data.accounts > 1 ? 'Saldo nas contas' : 'Saldo na conta'
  const link = (
    <Link to={month ? `/analise?mes=${month}` : '/analise'} className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-brand underline-offset-2 hover:underline">
      Detalhes do saldo em Análise ›
    </Link>
  )
  if (!showSaldo && isCurrent) {
    return (
      <Card aria-labelledby="saldo-prev" className="flex min-w-0 flex-col gap-3 bg-gradient-to-br from-card to-card2">
        <h2 id="saldo-prev" className="flex items-center gap-2 text-sm font-semibold text-muted"><Icon name="calendar" size={18} className="shrink-0 text-brand" />Previsto para {endDay}</h2>
        <p className={`leading-none ${projected < 0 ? 'text-bad' : ''}`}><Money cents={projected} size="tile" /></p>
        {link}
      </Card>
    )
  }
  return (
    <Card aria-labelledby="saldo-cc" className="flex min-w-0 flex-col gap-3 bg-gradient-to-br from-card to-card2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="saldo-cc" className="flex items-center gap-2 text-sm font-semibold text-muted"><Icon name="wallet" size={18} className="shrink-0 text-brand" />{title}</h2>
        <Delta vs={data.vs} goodWhen="up" compact />
      </div>
      <p className="leading-none"><Money cents={bank} size="tile" /></p>
      {isCurrent ? (
        <dl className="grid grid-cols-2 gap-3 border-t border-line pt-3">
          <div className="min-w-0">
            <dt className="text-xs text-muted">Livre após faturas</dt>
            <dd className="font-bold text-ok"><Money cents={available} /></dd>
          </div>
          {showPrev && (
            <div className="min-w-0">
              <dt className="text-xs text-muted">Previsto p/ {endDay}</dt>
              <dd className={`font-bold ${projected < 0 ? 'text-bad' : ''}`}><Money cents={projected} /></dd>
            </div>
          )}
        </dl>
      ) : <p className="text-sm text-muted">no fim de {monthLabel(monthOf(at)).toLowerCase()}</p>}
      {link}
    </Card>
  )
}
