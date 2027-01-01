import { useMemo } from 'react'
import { Vazio } from '../ui'
import { Link } from 'react-router'
import { useCategories, useContributions, useGoals, useWriteBill } from '../../data/finance'
import { useMonthBudgets } from '../../data/homeMoney'
import { labelOf } from '../../domain/categoryTree'
import type { Upcoming } from '../../domain/dashboard'
import { goalProgress, nearestGoal } from '../../domain/planning'
import { todayInSaoPaulo } from '../../lib/dates'
import type { Cents } from '../../lib/money'
import type { Slide } from '../Carrossel'
import { Icon } from '../icons'
import { Money } from '../Money'
import { Progress } from '../plan/common'
import { useToast } from '../Toast'
import { Bloco, Caixa, LinhaInicio, Valor } from './Caixa'
import { PessoaChip } from '../ajustes/Pessoas'
import { useAReceber, type AReceberData } from '../casa/useAReceber'
import { monthOf } from '../../lib/months'

const MES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']
const SHOW = 8

/** Linha "Planejamento": Próximos 30 dias (com ✓ Paguei nas contas), Orçamento do mês e Meta mais próxima. */
export function LinhaPlanejamento({ meId, today, upcoming, isCurrent }: { meId: string; today: string; upcoming: Upcoming[]; isCurrent: boolean }) {
  const ar = useAReceber(meId, monthOf(today))
  const slides: Slide[] = []
  if (isCurrent) slides.push({ key: 'dias30', name: 'Próximos 30 dias', node: <Proximos items={upcoming} /> })
  slides.push({ key: 'orcamento', name: 'Orçamento', node: <Orcamento today={today} /> })
  slides.push({ key: 'meta', name: 'Meta', node: <Meta meId={meId} today={today} /> })
  // "A receber": só aparece quando alguém deve algo (só a própria pessoa vê)
  if (ar.totalOpen > 0) slides.push({ key: 'receber', name: 'A receber', node: <AReceberCaixa ar={ar} /> })
  return <LinhaInicio id="linha-plan" title="Planejamento" link={{ to: '/planejar', text: 'Ver em Planejamento' }} slides={slides} />
}

function AReceberCaixa({ ar }: { ar: AReceberData }) {
  return (
    <Caixa id="cx-receber" icon="users" title="A receber"
      footer={<Link to="/casa?aba=receber" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver em Casa ›</Link>}>
      <Valor cents={ar.totalOpen} />
      <p className="text-sm text-muted">de {ar.owing.length} {ar.owing.length === 1 ? 'pessoa' : 'pessoas'} · não conta nos seus gastos</p>
      <ul className="flex flex-col divide-y divide-line">
        {ar.owing.slice(0, 4).map(({ person, m }) => (
          <li key={person.id} className="flex min-h-11 items-center gap-2 py-1">
            <PessoaChip person={person} size={28} />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{person.name}</span>
            <Money cents={m.due} className="shrink-0 text-sm font-bold" />
          </li>
        ))}
      </ul>
    </Caixa>
  )
}

function Proximos({ items }: { items: Upcoming[] }) {
  const late = items.filter((u) => u.state === 'overdue').length
  const write = useWriteBill()
  const toast = useToast()
  const pay = (u: Upcoming) => {
    const m = /^bill:(.+)\|(\d{4}-\d{2}-\d{2})$/.exec(u.key)
    if (!m) return
    write.mutate({ table: 'bill_payments', kind: 'insert', values: { bill_id: m[1], due_date: m[2], paid_on: todayInSaoPaulo(), amount_cents: u.amount } },
      { onSuccess: () => toast({ message: `${u.title}: marcada como paga.` }), onError: () => toast({ message: 'Não foi possível salvar. Tente de novo.' }) })
  }
  return (
    <Caixa id="cx-dias30" icon="calendar" title="Próximos 30 dias"
      badge={late > 0 ? <span className="rounded-full bg-bad-bg px-2.5 py-1 text-xs font-bold text-bad">{late} {late === 1 ? 'atrasada' : 'atrasadas'}</span> : undefined}
      footer={<Link to="/planejar?aba=contas" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver todas ({items.length}) ›</Link>}>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted"><Icon name="check" size={18} className="text-ok" /> Nada para pagar nos próximos 30 dias.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {items.slice(0, SHOW).map((u) => (
            <li key={u.key} className="flex min-h-12 items-center gap-3 py-1">
              <span className="num w-12 shrink-0 text-sm font-extrabold">{u.date.slice(8, 10)} <span className="text-[0.65rem] text-muted">{MES[Number(u.date.slice(5, 7)) - 1]}</span></span>
              <span className="min-w-0 grow">
                <span className="block truncate text-sm font-semibold">{u.title}</span>
                <span className="block truncate text-xs text-muted">{u.state === 'overdue' ? <span className="font-bold text-bad">Atrasada · </span> : u.state === 'today' ? <span className="font-bold text-warn">Vence hoje · </span> : null}{u.subtitle}</span>
              </span>
              {u.kind === 'bill' && (u.state === 'overdue' || u.state === 'today' || u.state === 'soon') ? (
                <button type="button" onClick={() => pay(u)} disabled={write.isPending}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-card2 px-3 text-xs font-bold text-ok hover:brightness-95">
                  <Icon name="check" size={14} />Paguei<span className="sr-only"> {u.title}</span>
                </button>
              ) : null}
              <Money cents={u.amount} className="shrink-0 text-sm font-bold" />
            </li>
          ))}
        </ul>
      )}
    </Caixa>
  )
}

function Orcamento({ today }: { today: string }) {
  const budgets = useMonthBudgets(today)
  const categories = useCategories()
  const near = budgets.filter((x) => x.st.level !== 'ok').length
  const list = [...budgets].sort((a, b) => b.st.pct - a.st.pct)
  const tone = (l: string) => (l === 'over' ? 'bad' : l === 'warn' ? 'warn' : 'brand') as 'bad' | 'warn' | 'brand'
  return (
    <Caixa id="cx-orcamento" icon="pie" title="Orçamento do mês"
      badge={near > 0 ? <span className="rounded-full bg-warn-bg px-2.5 py-1 text-xs font-bold text-warn">{near} perto do limite</span> : undefined}
      footer={<Link to="/planejar?aba=orcamento" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver orçamento ›</Link>}>
      {list.length === 0 ? <Vazio icon="pie">Nenhum orçamento ainda. Crie um em Planejamento.</Vazio> : (
        <ul className="flex flex-col gap-3">
          {list.slice(0, 7).map(({ b, st }) => {
            const name = `${labelOf(categories.data ?? [], b.category_id)}${b.scope === 'household' ? ' (Casa)' : ''}`
            return (
              <li key={b.id} className="flex flex-col gap-1">
                <span className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate font-semibold">{name}</span>
                  <span className="shrink-0 text-xs font-bold"><Money cents={st.spent} /> de <Money cents={st.limit} /></span>
                </span>
                <Progress pct={st.pct} tone={tone(st.level)} label={`Orçamento de ${name}`} />
              </li>
            )
          })}
        </ul>
      )}
    </Caixa>
  )
}

function Meta({ meId, today }: { meId: string; today: string }) {
  const goals = useGoals()
  const contributions = useContributions()
  const data = useMemo(() => {
    const byGoal = new Map<string, Cents[]>()
    for (const c of contributions.data ?? []) byGoal.set(c.goal_id, [...(byGoal.get(c.goal_id) ?? []), c.amount_cents])
    // Só as minhas e as da Casa: a meta pessoal de outra pessoa não aparece no meu Início
    const mine = (goals.data ?? []).filter((g) => g.scope === 'household' || g.owner_id === meId)
      .map((g) => ({ id: g.id, name: g.name, scope: g.scope, targetCents: g.target_cents, targetDate: g.target_date, archived: g.archived }))
    const best = nearestGoal(mine, byGoal, today)
    const others = mine.filter((g) => !g.archived && g.id !== best?.goal.id)
      .map((g) => ({ g, p: goalProgress(g.targetCents, byGoal.get(g.id) ?? [], g.targetDate, today) }))
      .filter((x) => x.p.missing > 0).slice(0, 3)
    return { best, others }
  }, [goals.data, contributions.data, meId, today])
  const { best, others } = data
  const footer = <Link to="/planejar?aba=metas" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver metas ›</Link>
  if (!best) {
    return <Caixa id="cx-meta" icon="gift" title="Meta mais próxima" footer={footer}><Vazio icon="gift">Nenhuma meta em andamento.</Vazio></Caixa>
  }
  const { goal, progress } = best
  const date = goal.targetDate ? `${goal.targetDate.slice(5, 7)}/${goal.targetDate.slice(0, 4)}` : null
  return (
    <Caixa id="cx-meta" icon="gift" title="Meta mais próxima" footer={footer}
      badge={<span className="num rounded-full bg-card2 px-2.5 py-1 text-xs font-bold">{Math.floor(progress.pct)}%</span>}>
      <div>
        <p className="text-lg font-bold">{goal.name}{goal.scope === 'household' ? <span className="text-sm font-normal text-muted"> · Casa</span> : null}</p>
        <div className="flex flex-wrap items-baseline gap-x-2"><Valor cents={progress.saved} /><span className="text-sm text-muted">de <Money cents={goal.targetCents} /></span></div>
      </div>
      <Progress pct={progress.pct} tone="ok" label={`Progresso da meta ${goal.name}`} />
      <div className="grid grid-cols-3 gap-2">
        <Bloco label="Faltam" cents={progress.missing} />
        {progress.perMonth !== null && <Bloco label="Por mês" cents={progress.perMonth} tone="warn" />}
        {date && <Bloco label="Até" text={date} tone="ok" />}
      </div>
      {others.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-bold tracking-wide text-muted">Outras metas</h4>
          <ul className="flex flex-col gap-2">
            {others.map(({ g, p }) => (
              <li key={g.id} className="flex flex-col gap-1">
                <span className="flex justify-between gap-2 text-sm"><span className="truncate">{g.name}{g.scope === 'household' ? <span className="text-muted"> · Casa</span> : null}</span><span className="num shrink-0 font-bold">{Math.floor(p.pct)}%</span></span>
                <Progress pct={p.pct} tone="ok" label={`Progresso da meta ${g.name}`} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Caixa>
  )
}
