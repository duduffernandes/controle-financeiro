import { useState, type FormEvent } from 'react'
import { useContributions, useGoals, useWriteGoal, type GoalRow } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { goalProgress } from '../../domain/planning'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { Money } from '../Money'
import { useToast } from '../Toast'
import { Button, Field, Notice } from '../ui'
import { Card, Progress, type PlanScope } from './common'
import { SugestaoMetas } from './SugestaoMetas'

export function Metas({ scope }: { scope: PlanScope }) {
  const { meId, nameOf } = useViewer()
  const goals = useGoals()
  const contributions = useContributions()
  const write = useWriteGoal()
  const toast = useToast()
  const today = todayInSaoPaulo()
  const [adding, setAdding] = useState(false)
  const [contributing, setContributing] = useState<string | null>(null)
  const [history, setHistory] = useState<string | null>(null)
  const list = (goals.data ?? []).filter((g) => g.scope === scope && !g.archived && (scope === 'household' || g.owner_id === meId))

  if (goals.isPending || contributions.isPending) return <p>Carregando…</p>

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">Aporte não é gasto: é dinheiro que você separou. Ele não entra no custo do mês.</p>
      {scope === 'personal' && (
        <SugestaoMetas goals={list} today={today} needs={list.map((g) => {
          const p = goalProgress(g.target_cents, (contributions.data ?? []).filter((c) => c.goal_id === g.id).map((c) => c.amount_cents), g.target_date, today)
          return { id: g.id, perMonth: p.missing > 0 ? p.perMonth : null, missing: p.missing }
        })} />
      )}
      {list.length === 0 && !adding && <Notice>Nenhuma meta. Ex.: reserva de emergência, viagem, troca de carro.</Notice>}
      <ul className="flex flex-col gap-2">
        {list.map((g) => {
          const items = (contributions.data ?? []).filter((c) => c.goal_id === g.id)
          const p = goalProgress(g.target_cents, items.map((c) => c.amount_cents), g.target_date, today)
          return (
            <Card key={g.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{g.name}</span>
                <span className="num text-sm"><Money cents={p.saved} /> de <Money cents={g.target_cents} /> ({Math.round(p.pct)}%)</span>
              </div>
              <Progress pct={p.pct} tone={p.missing === 0 ? 'ok' : 'brand'} label={`${g.name}: ${Math.round(p.pct)}%`} />
              <p className="text-sm text-muted">
                {p.missing === 0 ? 'Meta alcançada!' : <>Faltam <Money cents={p.missing} />.</>}
                {g.target_date && p.perMonth !== null && p.missing > 0 && (
                  <> Para chegar até {formatDateBR(g.target_date)}, guarde <Money cents={p.perMonth} /> por mês ({p.monthsLeft} {p.monthsLeft === 1 ? 'mês' : 'meses'}).</>
                )}
              </p>
              {contributing === g.id ? <ContributionForm goal={g} onDone={() => setContributing(null)} /> : (
                <div className="flex flex-wrap gap-1">
                  <Button variant="secondary" onClick={() => setContributing(g.id)}>Registrar aporte</Button>
                  {items.length > 0 && <Button variant="ghost" aria-expanded={history === g.id} onClick={() => setHistory(history === g.id ? null : g.id)}>Histórico ({items.length})</Button>}
                  <Button variant="ghost" onClick={() => write.mutate({ table: 'goals', kind: 'update', id: g.id, values: { archived: true } }, {
                    onSuccess: () => toast({ message: 'Meta arquivada.', actionLabel: 'Desfazer', onAction: () => write.mutate({ table: 'goals', kind: 'update', id: g.id, values: { archived: false } }) }),
                  })}>Arquivar</Button>
                </div>
              )}
              {history === g.id && (
                <ul className="flex flex-col divide-y divide-line text-sm">
                  {[...items].reverse().map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                      <span>{formatDateBR(c.date)} · {c.amount_cents < 0 ? 'retirada' : 'aporte'}{scope === 'household' ? ` de ${c.created_by === meId ? 'você' : nameOf(c.created_by)}` : ''}{c.note ? ` · ${c.note}` : ''}</span>
                      <span className="flex items-center gap-1"><Money cents={c.amount_cents} signed />
                        <Button variant="ghost" aria-label="Excluir aporte" onClick={() => write.mutate({ table: 'goal_contributions', kind: 'delete', id: c.id })}>Excluir</Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )
        })}
      </ul>
      {adding ? <GoalForm scope={scope} onDone={() => setAdding(false)} /> : <Button className="w-fit" onClick={() => setAdding(true)}>+ Nova meta</Button>}
    </div>
  )
}

function ContributionForm({ goal, onDone }: { goal: GoalRow; onDone: () => void }) {
  const write = useWriteGoal()
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayInSaoPaulo())
  const [note, setNote] = useState('')
  const [withdraw, setWithdraw] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseBRLToCents(amount)
    if (cents === null || cents <= 0) return setError('Valor inválido.')
    try {
      await write.mutateAsync({ table: 'goal_contributions', kind: 'insert', values: { goal_id: goal.id, date, amount_cents: withdraw ? -cents : cents, note: note.trim() || null } })
      toast({ message: withdraw ? 'Retirada registrada.' : 'Aporte registrado.' })
      onDone()
    } catch {
      setError('Não foi possível salvar.')
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-2">
      <Field label="Valor" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" error={error} />
      <Field label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <Field label="Observação (opcional)" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5" checked={withdraw} onChange={(e) => setWithdraw(e.target.checked)} /> É uma retirada</label>
      <div className="flex gap-2"><Button type="submit">Salvar</Button><Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button></div>
    </form>
  )
}

function GoalForm({ scope, onDone }: { scope: PlanScope; onDone: () => void }) {
  const write = useWriteGoal()
  const toast = useToast()
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [date, setDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseBRLToCents(target)
    if (!name.trim()) return setError('Dê um nome para a meta.')
    if (cents === null || cents <= 0) return setError('Valor inválido. Exemplo: 10.000,00')
    try {
      await write.mutateAsync({ table: 'goals', kind: 'insert', values: { scope, name: name.trim(), target_cents: cents, target_date: date || null } })
      toast({ message: 'Meta criada.' })
      onDone()
    } catch {
      setError('Não foi possível salvar.')
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4">
      <Field label="Nome da meta" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Reserva de emergência" />
      <Field label="Quanto quer juntar" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="0,00"
        hint={target && parseBRLToCents(target) ? `= ${formatCents(parseBRLToCents(target) ?? 0)}` : 'Ex.: 10.000,00'} />
      <Field label="Até quando (opcional)" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <div className="flex gap-2"><Button type="submit">Criar meta</Button><Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button></div>
    </form>
  )
}
