import { useMemo } from 'react'
import { Link } from 'react-router'
import { toTx, useTransactions, type GoalRow } from '../../data/finance'
import { useIncomePlans } from '../../data/incomePlans'
import { useViewer } from '../../data/viewer'
import { costOf } from '../../domain/average'
import { savingCapacity, splitForGoals, type GoalNeed } from '../../domain/goalPlan'
import { incomeEffect } from '../../domain/rules'
import { monthLabel, monthOf, type YearMonth } from '../../lib/months'
import { useCostEntries } from '../home/Painel'
import { Money } from '../Money'

/** "Quanto dá para guardar": sobra média do mês dividida entre as minhas metas (só na visão Meu). */
export function SugestaoMetas({ goals, needs, today }: { goals: GoalRow[]; needs: GoalNeed[]; today: string }) {
  const { meId } = useViewer()
  const txs = useTransactions(meId)
  const plans = useIncomePlans(meId)
  const cost = useCostEntries(meId ?? '', 'me')

  const capacity = useMemo(() => {
    const costByMonth = new Map<YearMonth, number>()
    const byMonth = new Map<YearMonth, typeof cost.entries>()
    for (const e of cost.entries) {
      if (e.outsideAverage) continue
      byMonth.set(monthOf(e.date), [...(byMonth.get(monthOf(e.date)) ?? []), e])
    }
    for (const [m, list] of byMonth) costByMonth.set(m, costOf(list, meId ?? ''))
    const incomeByMonth = new Map<YearMonth, number>()
    for (const r of txs.data ?? []) {
      const v = incomeEffect(toTx(r))
      if (v !== 0) incomeByMonth.set(monthOf(r.date), (incomeByMonth.get(monthOf(r.date)) ?? 0) + v)
    }
    const active = (plans.data ?? []).filter((p) => !p.archived)
    const plannedIncome = active.length ? active.reduce((s, p) => s + p.amount_cents, 0) : null
    return savingCapacity({ plannedIncome, incomeByMonth, costByMonth, dataMonths: cost.dataMonths, today })
  }, [cost.entries, cost.dataMonths, txs.data, plans.data, meId, today])

  if (cost.loading || txs.isPending || plans.isPending || needs.length === 0) return null
  if (!capacity) return <p className="flex min-w-0 flex-col gap-2 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4 text-sm text-muted">A sugestão de quanto guardar aparece quando houver pelo menos um mês completo de lançamentos.</p>

  const split = splitForGoals(capacity.free, needs)
  const nameOf = (id: string) => goals.find((g) => g.id === id)?.name ?? ''
  const period = capacity.months.length === 1 ? monthLabel(capacity.months[0] ?? '').toLowerCase() : `últimos ${String(capacity.months.length)} meses completos`

  return (
    <section aria-labelledby="quanto-guardar" className="flex min-w-0 flex-col gap-2 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4 gap-3">
        <h3 id="quanto-guardar" className="font-semibold">Quanto dá para guardar por mês</h3>
        <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
          <dt>{capacity.incomeSource === 'planned' ? <>Entradas previstas (<Link to="/planejar?aba=entradas" className="text-brand underline">ver</Link>)</> : `Média das entradas (${period})`}</dt>
          <dd className="text-right"><Money cents={capacity.income} /></dd>
          <dt>Meu custo real médio ({period})</dt>
          <dd className="text-right">− <Money cents={capacity.cost} /></dd>
          <dt className="font-semibold">Sobra por mês</dt>
          <dd className={`text-right font-semibold ${capacity.free < 0 ? 'text-bad' : ''}`}><Money cents={capacity.free} signed={capacity.free < 0} /></dd>
        </dl>
        <p className="text-xs text-muted">O custo real já inclui contas fixas, cartão, parcelas e investimentos. Gastos marcados “fora da média” ficam de fora.</p>
        {capacity.free <= 0 ? (
          <p className="text-sm font-medium text-bad">Na média, não está sobrando dinheiro. Veja em Economizar onde dá para cortar.</p>
        ) : (
          <>
            <ul className="flex flex-col divide-y divide-line text-sm">
              {split.rows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <span className="font-medium">{nameOf(r.id)}</span>
                  <span className="text-right">
                    <Money cents={r.suggested} className="font-semibold" />/mês
                    {r.needed !== null && r.suggested < r.needed && <span className="block text-xs text-warn">o prazo pede <Money cents={r.needed} /></span>}
                    {r.needed === null && r.suggested === 0 && <span className="block text-xs text-muted">{needs.find((n) => n.id === r.id)?.missing === 0 ? 'meta completa' : 'sem sobra para esta'}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {split.shortfall > 0 && <p className="text-sm text-warn">Para cumprir todos os prazos faltam <Money cents={split.shortfall} /> por mês. Dá para alongar um prazo ou cortar gastos.</p>}
            {split.leftover >= 1000 && <p className="text-sm text-muted">Ainda sobram <Money cents={split.leftover} /> por mês sem meta.</p>}
          </>
        )}
    </section>
  )
}
