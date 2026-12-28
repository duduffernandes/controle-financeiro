import { useMemo, useState, type FormEvent } from 'react'
import { budgetKeys, labelOf } from '../../domain/categoryTree'
import { Link } from 'react-router'
import { toTx, useBudgets, useCategories, useHouseholdExpenses, useTransactions, useWriteBudget, type Category } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { budgetStatus, suggestLimit } from '../../domain/planning'
import { spendingEffect } from '../../domain/rules'
import { todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { monthLabel, monthOf, type YearMonth } from '../../lib/months'
import { Money } from '../Money'
import { MonthPicker } from '../MonthPicker'
import { useToast } from '../Toast'
import { Button, Field, Notice } from '../ui'
import { Card, Progress, selectClass, type PlanScope } from './common'

/** Gasto por categoria e por mês: pessoal = meus gastos pessoais; Casa = gastos da casa. */
export function useMonthlyByCategory(scope: PlanScope) {
  const { meId } = useViewer()
  const txs = useTransactions(meId)
  const household = useHouseholdExpenses()
  const categories = useCategories()
  return useMemo(() => {
    const cats = categories.data ?? []
    const map = new Map<string, Map<YearMonth, number>>()
    const dataMonths = new Set<YearMonth>()
    // O gasto de uma subcategoria também soma no grupo (orçamento por grupo = grupo + subcategorias)
    const add = (cat: string | null, m: YearMonth, v: number) => {
      for (const key of budgetKeys(cats, cat)) {
        const inner = map.get(key) ?? new Map<YearMonth, number>()
        inner.set(m, (inner.get(m) ?? 0) + v)
        map.set(key, inner)
      }
    }
    if (scope === 'personal') {
      for (const t of txs.data ?? []) {
        dataMonths.add(monthOf(t.date))
        if (t.scope !== 'personal') continue
        const v = spendingEffect(toTx(t))
        if (v !== 0) add(t.category_id, monthOf(t.date), v)
      }
    } else {
      for (const h of household.data ?? []) {
        dataMonths.add(monthOf(h.date))
        add(h.category_id, monthOf(h.date), h.amount_cents)
      }
    }
    return { byCategory: map, dataMonths, loading: txs.isPending || household.isPending }
  }, [scope, txs.data, txs.isPending, household.data, household.isPending, categories.data])
}

export function Orcamento({ scope }: { scope: PlanScope }) {
  const { meId } = useViewer()
  const budgets = useBudgets()
  const categories = useCategories()
  const write = useWriteBudget()
  const toast = useToast()
  const today = todayInSaoPaulo()
  const [month, setMonth] = useState<YearMonth>(monthOf(today))
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const { byCategory, dataMonths, loading } = useMonthlyByCategory(scope)

  const mine = (budgets.data ?? []).filter((b) => b.scope === scope && (scope === 'household' || b.owner_id === meId))
  const expenseCats = (categories.data ?? []).filter((c) => c.kind === 'expense' && !c.archived)
  const catName = (id: string) => labelOf(categories.data ?? [], id)
  const spentOf = (cat: string) => byCategory.get(cat)?.get(month) ?? 0
  const suggestionOf = (cat: string) => suggestLimit(byCategory.get(cat) ?? new Map(), monthOf(today), dataMonths)
  const link = (cat: string) => scope === 'personal' ? `/lancamentos?mes=${month}&categoria=${cat}` : `/casa?mes=${month}&categoria=${cat}#lista-casa`

  const totals = mine.reduce((s, b) => ({ limit: s.limit + b.limit_cents, spent: s.spent + spentOf(b.category_id) }), { limit: 0, spent: 0 })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          {scope === 'personal' ? 'Conta só os seus gastos pessoais de cada categoria.' : 'Conta os gastos da Casa de cada categoria, pagos por qualquer um.'}
        </p>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      {loading || budgets.isPending ? <p>Carregando…</p> : mine.length === 0 && !adding ? (
        <Notice>Nenhum limite ainda. Comece pelas categorias em que você mais gasta: o app sugere um valor pela sua média.</Notice>
      ) : (
        <>
          {mine.length > 0 && (
            <p className="text-sm">
              Total em {monthLabel(month)}: <Money cents={totals.spent} /> de <Money cents={totals.limit} />
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {mine.map((b) => {
              const st = budgetStatus(spentOf(b.category_id), b.limit_cents, month, today)
              const tone = st.level === 'over' ? 'bad' : st.level === 'warn' ? 'warn' : 'brand'
              return (
                <Card key={b.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link to={link(b.category_id)} className="font-medium underline-offset-2 hover:underline">{catName(b.category_id)}</Link>
                    <span className="num text-sm"><Money cents={st.spent} /> de <Money cents={st.limit} /> ({Math.round(st.pct)}%)</span>
                  </div>
                  <Progress pct={st.pct} tone={tone} label={`${catName(b.category_id)}: ${Math.round(st.pct)}% do limite`} />
                  <p className={`text-sm ${st.level === 'over' ? 'font-medium text-bad' : st.level === 'warn' ? 'font-medium text-warn' : 'text-muted'}`}>
                    {st.level === 'over' ? <>Passou do limite em <Money cents={-st.remaining} />.</>
                      : st.level === 'warn' ? <>Atenção: já usou {Math.round(st.pct)}%. Restam <Money cents={st.remaining} />.</>
                        : <>Restam <Money cents={st.remaining} />.</>}
                    {st.perDay !== null && st.remaining > 0 && <> Dá para gastar <Money cents={st.perDay} /> por dia até o fim do mês.</>}
                  </p>
                  {editing === b.id ? (
                    <LimitForm initial={b.limit_cents} suggestion={suggestionOf(b.category_id)} onCancel={() => setEditing(null)}
                      onSave={async (cents) => {
                        await write.mutateAsync({ table: 'budgets', kind: 'update', id: b.id, values: { limit_cents: cents } })
                        setEditing(null)
                        toast({ message: 'Limite atualizado.' })
                      }} />
                  ) : (
                    <div className="flex gap-1">
                      <Button variant="ghost" onClick={() => setEditing(b.id)}>Mudar limite</Button>
                      <Button variant="ghost" onClick={() => write.mutate({ table: 'budgets', kind: 'delete', id: b.id }, { onSuccess: () => toast({ message: 'Limite removido.' }) })}>Remover</Button>
                    </div>
                  )}
                </Card>
              )
            })}
          </ul>
        </>
      )}

      {adding ? (
        <NewBudget scope={scope} used={new Set(mine.map((b) => b.category_id))} categories={expenseCats} suggestionOf={suggestionOf}
          onDone={() => setAdding(false)} />
      ) : (
        <Button className="w-fit" onClick={() => setAdding(true)}>+ Novo limite</Button>
      )}
    </div>
  )
}

function LimitForm({ initial, suggestion, onSave, onCancel }: { initial?: number; suggestion: number | null; onSave: (cents: number) => Promise<void>; onCancel: () => void }) {
  const [value, setValue] = useState(initial ? formatCents(initial).replace('R$', '').trim() : '')
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseBRLToCents(value)
    if (cents === null || cents <= 0) return setError('Valor inválido. Exemplo: 600,00')
    try {
      await onSave(cents)
    } catch {
      setError('Não foi possível salvar.')
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-2">
      <Field label="Limite por mês" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0,00" error={error} />
      {suggestion !== null && (
        <button type="button" className="min-h-11 w-fit text-sm underline" onClick={() => setValue(formatCents(suggestion).replace('R$', '').trim())}>
          Usar o sugerido pela média: {formatCents(suggestion)}
        </button>
      )}
      <div className="flex gap-2">
        <Button type="submit">Salvar</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  )
}

function NewBudget({ scope, used, categories, suggestionOf, onDone }: {
  scope: PlanScope; used: Set<string>; categories: Category[]; suggestionOf: (c: string) => number | null; onDone: () => void
}) {
  const write = useWriteBudget()
  const toast = useToast()
  const free = categories.filter((c) => !used.has(c.id))
  const [cat, setCat] = useState(free[0]?.id ?? '')
  if (free.length === 0) return <Notice>Todas as categorias já têm limite.</Notice>
  return (
    <div className="flex flex-col gap-2 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Categoria</span>
        <select className={selectClass} value={cat} onChange={(e) => setCat(e.target.value)}>
          {free.map((c) => <option key={c.id} value={c.id}>{labelOf(categories, c.id)}{c.parent_id === null && categories.some((k) => k.parent_id === c.id) ? ' (grupo inteiro)' : ''}</option>)}
        </select>
      </label>
      <LimitForm key={cat} suggestion={suggestionOf(cat)} onCancel={onDone} onSave={async (cents) => {
        await write.mutateAsync({ table: 'budgets', kind: 'insert', values: { scope, category_id: cat, limit_cents: cents } })
        toast({ message: 'Limite criado.' })
        onDone()
      }} />
    </div>
  )
}
