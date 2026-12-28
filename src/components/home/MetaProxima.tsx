import { useMemo } from 'react'
import { Link } from 'react-router'
import { useContributions, useGoals } from '../../data/finance'
import { nearestGoal } from '../../domain/planning'
import { formatDateBR } from '../../lib/dates'
import type { Cents } from '../../lib/money'
import { Money } from '../Money'
import { Progress } from '../plan/common'
import { Card } from '../ui'
import { Icon } from '../icons'

/** A meta mais próxima (minha ou da Casa): quanto já foi guardado, quanto falta e quanto por mês. */
export function MetaProxima({ meId, today }: { meId: string; today: string }) {
  const goals = useGoals()
  const contributions = useContributions()
  const best = useMemo(() => {
    const byGoal = new Map<string, Cents[]>()
    for (const c of contributions.data ?? []) byGoal.set(c.goal_id, [...(byGoal.get(c.goal_id) ?? []), c.amount_cents])
    // Só as minhas e as da Casa: a meta pessoal de outra pessoa não aparece no meu Início
    const mine = (goals.data ?? []).filter((g) => g.scope === 'household' || g.owner_id === meId)
      .map((g) => ({ id: g.id, name: g.name, scope: g.scope, targetCents: g.target_cents, targetDate: g.target_date, archived: g.archived }))
    return nearestGoal(mine, byGoal, today)
  }, [goals.data, contributions.data, meId, today])
  if (!best) return null
  const { goal, progress } = best
  return (
    <Card aria-labelledby="meta-home">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-ok-bg text-ok" aria-hidden="true"><Icon name="gift" size={20} /></span>
        <div className="min-w-0 grow">
          <h2 id="meta-home" className="text-lg font-bold">Meta mais próxima</h2>
          <p className="truncate text-sm text-muted">{goal.name}{goal.scope === 'household' ? ' · Casa' : ''}</p>
        </div>
        <Link to="/planejar?aba=metas" className="shrink-0 text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver metas</Link>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        <p className="flex flex-wrap items-baseline justify-between gap-2">
          <span><Money cents={progress.saved} size="lg" /> <span className="text-sm text-muted">de <Money cents={goal.targetCents} /></span></span>
          <span className="num text-sm font-semibold">{Math.floor(progress.pct)}%</span>
        </p>
        <Progress pct={progress.pct} tone="ok" label={`Progresso da meta ${goal.name}`} />
        <p className="text-sm text-muted">
          Faltam <Money cents={progress.missing} className="font-semibold text-ink" />
          {progress.perMonth !== null && goal.targetDate && <>: <Money cents={progress.perMonth} className="font-semibold text-ink" /> por mês até {formatDateBR(goal.targetDate)}</>}.
        </p>
      </div>
    </Card>
  )
}
