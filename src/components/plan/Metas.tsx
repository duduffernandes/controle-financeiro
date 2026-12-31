import { useEffect, useState, type FormEvent } from 'react'
import { useContributions, useGoals, useWriteGoal, type GoalRow } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { goalBadge, goalProgress, type GoalBadge } from '../../domain/planning'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { Money } from '../Money'
import { useToast } from '../Toast'
import { Button, Esqueleto, Field, Notice } from '../ui'
import { TwoCol } from '../layout/TwoCol'
import { Badge, PaceBar, Panel, Tile, Tiles, panel } from './parts'
import type { PlanScope } from './common'
import { SugestaoMetas } from './SugestaoMetas'

const BADGE: Record<GoalBadge, { label: string; tone: 'ok' | 'bad' | 'warn' | 'info' | 'muted' }> = {
  done: { label: 'alcançada', tone: 'ok' }, on_track: { label: 'no ritmo', tone: 'ok' }, late: { label: 'atrasada', tone: 'bad' },
  almost: { label: 'quase lá', tone: 'warn' }, not_started: { label: 'não começou', tone: 'muted' },
}
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const shortDate = (d: string) => `${MES[Number(d.slice(5, 7)) - 1] ?? ''}/${d.slice(2, 4)}`

export function Metas({ scope, onSummary }: { scope: PlanScope; onSummary: (s: string) => void }) {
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
  const itemsOf = (id: string) => (contributions.data ?? []).filter((c) => c.goal_id === id)
  const progress = list.map((g) => ({ g, items: itemsOf(g.id), p: goalProgress(g.target_cents, itemsOf(g.id).map((c) => c.amount_cents), g.target_date, today) }))
  const saved = progress.reduce((t, x) => t + x.p.saved, 0)
  const target = list.reduce((t, g) => t + g.target_cents, 0)
  const loading = goals.isPending || contributions.isPending

  useEffect(() => {
    if (loading) return
    onSummary(list.length === 0 ? 'Nenhuma meta ainda' : `${list.length} ${list.length === 1 ? 'meta' : 'metas'} · ${formatCents(saved)} juntados`)
  }, [loading, list.length, saved, onSummary])

  if (loading) return <Esqueleto linhas={3} texto="Carregando metas…" />

  const main = (
    <>
      <p className="text-sm text-muted">Aporte não é gasto: é dinheiro que você separou. Ele não entra no custo do mês.</p>
      {list.length === 0 && !adding && <Notice>Nenhuma meta. Ex.: reserva de emergência, viagem, troca de carro.</Notice>}
      {adding && <GoalForm scope={scope} onDone={() => setAdding(false)} />}
      <ul className={`grid min-w-0 gap-4 ${list.length > 1 ? "xl:grid-cols-2" : ""}`}>
        {progress.map(({ g, items, p }) => {
          const badge = goalBadge(g.target_cents, items.map((c) => ({ date: c.date, cents: c.amount_cents })), g.target_date, today)
          return (
            <li key={g.id} className={panel}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="min-w-0 font-bold">{g.name}</h3>
                <span className="flex flex-wrap gap-1">
                  {badge && <Badge tone={BADGE[badge].tone}>{BADGE[badge].label}</Badge>}
                  {g.scope === 'household' && <Badge tone="info">Casa</Badge>}
                </span>
              </div>
              <p className="num"><Money cents={p.saved} size="lg" /> <span className="text-sm text-muted">de <Money cents={g.target_cents} /></span></p>
              <PaceBar pct={p.pct} tone={p.missing === 0 ? 'ok' : badge === 'late' ? 'warn' : 'brand'} label={`${g.name}: ${Math.round(p.pct)}%`} />
              <p className="text-sm text-muted">
                <span className="font-semibold text-ink">{Math.round(p.pct)}%</span>
                {p.missing === 0 ? ' · meta alcançada!' : <> · faltam <Money cents={p.missing} /></>}
                {g.target_date && <> · até {shortDate(g.target_date)}</>}
                {p.perMonth !== null && p.missing > 0 && <> · <Money cents={p.perMonth} />/mês</>}
              </p>
              {contributing === g.id ? <ContributionForm goal={g} onDone={() => setContributing(null)} /> : (
                <div className="flex flex-wrap gap-1">
                  <Button variant="secondary" onClick={() => setContributing(g.id)}>+ Registrar aporte<span className="sr-only"> em {g.name}</span></Button>
                  {items.length > 0 && <Button variant="ghost" aria-expanded={history === g.id} onClick={() => setHistory(history === g.id ? null : g.id)}>Histórico ({items.length})</Button>}
                  <Button variant="ghost" onClick={() => write.mutate({ table: 'goals', kind: 'update', id: g.id, values: { archived: true } }, {
                    onSuccess: () => toast({ message: 'Meta arquivada.', actionLabel: 'Desfazer', onAction: () => write.mutate({ table: 'goals', kind: 'update', id: g.id, values: { archived: false } }) }),
                  })}>Arquivar<span className="sr-only"> {g.name}</span></Button>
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
            </li>
          )
        })}
      </ul>
    </>
  )

  const side = (
    <>
      {scope === 'personal' && (
        <SugestaoMetas goals={list} today={today} needs={progress.map(({ g, p }) => ({ id: g.id, perMonth: p.missing > 0 ? p.perMonth : null, missing: p.missing }))} />
      )}
      <Panel id="suas-metas" title={scope === 'household' ? 'Metas da Casa' : 'Suas metas'} icon="gift">
        <Tiles>
          <Tile label="Juntado" tone="ok"><Money cents={saved} /></Tile>
          <Tile label="Objetivo"><Money cents={target} /></Tile>
        </Tiles>
        {target > 0 && <PaceBar pct={(saved / target) * 100} tone="ok" label={`Juntado ${Math.round((saved / target) * 100)}% do objetivo`} />}
        {!adding && <Button className="w-fit" onClick={() => setAdding(true)}>+ Criar meta</Button>}
      </Panel>
    </>
  )

  return <TwoCol main={main} side={side} sideLabel="Resumo das metas" />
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
