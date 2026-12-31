import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { budgetKeys, labelOf } from '../../domain/categoryTree'
import { Link } from 'react-router'
import { toTx, useBudgets, useCategories, useHouseholdExpenses, useTransactions, useWriteBudget, type Category } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { budgetPace, budgetStatus, suggestLimit } from '../../domain/planning'
import { spendingEffect } from '../../domain/rules'
import { todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { monthLabel, monthOf, type YearMonth } from '../../lib/months'
import { Money } from '../Money'
import { TwoCol } from '../layout/TwoCol'
import { useToast } from '../Toast'
import { Button, Esqueleto, Field, Notice } from '../ui'
import { selectClass, type PlanScope } from './common'
import { PaceBar, Panel, Tile, Tiles, panel } from './parts'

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

const daysIn = (m: YearMonth) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate()

export function Orcamento({ scope, month, onSummary }: { scope: PlanScope; month: YearMonth; onSummary: (s: string) => void }) {
  const { meId } = useViewer()
  const budgets = useBudgets()
  const categories = useCategories()
  const write = useWriteBudget()
  const toast = useToast()
  const today = todayInSaoPaulo()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const { byCategory, dataMonths, loading } = useMonthlyByCategory(scope)

  const mine = (budgets.data ?? []).filter((b) => b.scope === scope && (scope === 'household' || b.owner_id === meId))
  const expenseCats = (categories.data ?? []).filter((c) => c.kind === 'expense' && !c.archived)
  const catName = (id: string) => labelOf(categories.data ?? [], id)
  const spentOf = (cat: string) => byCategory.get(cat)?.get(month) ?? 0
  const suggestionOf = (cat: string) => suggestLimit(byCategory.get(cat) ?? new Map(), monthOf(today), dataMonths)
  const link = (cat: string) => scope === 'personal' ? `/lancamentos?mes=${month}&categoria=${cat}` : `/casa?mes=${month}&categoria=${cat}#lista-casa`

  // Dia do mês para o ritmo: mês atual = hoje; mês passado = mês inteiro; mês futuro = nada ainda
  const days = daysIn(month)
  const day = month === monthOf(today) ? Number(today.slice(8)) : month < monthOf(today) ? days : 0
  const rows = mine.map((b) => ({ b, st: budgetStatus(spentOf(b.category_id), b.limit_cents, month, today), pace: budgetPace(spentOf(b.category_id), b.limit_cents, day, days) }))
    .sort((x, y) => y.pace.pct - x.pace.pct)
  const totals = rows.reduce((s, r) => ({ limit: s.limit + r.b.limit_cents, spent: s.spent + r.st.spent }), { limit: 0, spent: 0 })
  const total = budgetPace(totals.spent, totals.limit, day, days)
  const counts = {
    ok: rows.filter((r) => !r.pace.over && !r.pace.near).length,
    near: rows.filter((r) => r.pace.near).length,
    over: rows.filter((r) => r.pace.over).length,
  }
  const used = new Set(mine.map((b) => b.category_id))
  // Grupos sem limite (só os de cima, para não sugerir grupo e subcategoria juntos)
  const tops = expenseCats.filter((c) => c.parent_id === null && !used.has(c.id))
  const noLimit = tops.filter((c) => spentOf(c.id) > 0).length
  const suggestions = tops.map((c) => ({ c, v: suggestionOf(c.id) })).filter((x): x is { c: Category; v: number } => x.v !== null && x.v > 0)
    .sort((a, b) => b.v - a.v).slice(0, 4)
  const monthName = monthLabel(month).split(' ')[0]?.toLowerCase() ?? ''

  useEffect(() => {
    if (loading || budgets.isPending) return
    onSummary(mine.length === 0 ? 'Ainda sem limites'
      : `${formatCents(totals.spent)} de ${formatCents(totals.limit)} · ${mine.length} ${mine.length === 1 ? 'categoria' : 'categorias'} com limite`)
  }, [loading, budgets.isPending, mine.length, totals.spent, totals.limit, onSummary])

  if (loading || budgets.isPending) return <Esqueleto linhas={4} texto="Carregando o orçamento…" />

  const main = (
    <>
      <p className="text-sm text-muted">
        {scope === 'personal' ? 'Conta só os seus gastos pessoais de cada categoria.' : 'Conta os gastos da Casa de cada categoria, pagos por qualquer um.'}
        {day > 0 && day < days && <> O risco preto na barra é hoje ({total.todayPct}% do mês).</>}
      </p>
      {mine.length === 0 && !adding ? (
        <Notice>Nenhum limite ainda. Comece pelas categorias em que você mais gasta: o app sugere um valor pela sua média.</Notice>
      ) : mine.length > 0 && (
        <section aria-labelledby="limites" className={panel}>
          <h2 id="limites" className="sr-only">Limites por categoria</h2>
          <div aria-hidden="true" className="hidden grid-cols-[minmax(0,12rem)_minmax(0,1fr)_11rem_8rem_6rem] gap-4 border-b border-line pb-2 text-xs font-semibold text-muted xl:grid">
            <span>Categoria</span><span>Usado do limite{day > 0 && day < days ? ` · risco preto = hoje (${total.todayPct}% do mês)` : ''}</span><span className="text-right">Gasto / limite</span><span>Situação</span><span />
          </div>
          <ul className="flex flex-col divide-y divide-line">
            {rows.map(({ b, st, pace }) => {
              const name = catName(b.category_id)
              const text = pace.over ? 'text-bad' : pace.near ? 'text-warn' : 'text-muted'
              return (
                <li key={b.id} className="flex flex-col gap-2 py-3 xl:grid xl:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_11rem_8rem_6rem] xl:items-center xl:gap-4">
                  <Link to={link(b.category_id)} className="min-w-0 truncate font-semibold underline-offset-2 hover:underline">{name}</Link>
                  <PaceBar pct={pace.pct} todayPct={day > 0 && day < days ? pace.todayPct : null} tone={pace.tone}
                    label={`${name}: ${Math.round(pace.pct)}% do limite${day > 0 && day < days ? `, com ${pace.todayPct}% do mês passado` : ''}`} />
                  <span className="num text-sm xl:text-right"><Money cents={st.spent} /> <span className="text-muted">/ <Money cents={st.limit} /></span></span>
                  <span className={`text-sm font-semibold ${text}`}>
                    {pace.over ? <>Passou <Money cents={-st.remaining} /></> : <>Restam <Money cents={st.remaining} /></>}
                    {!pace.over && pace.near && <span className="block text-xs font-medium">perto do limite</span>}
                  </span>
                  {editing === b.id ? (
                    <div className="xl:col-span-5">
                      <LimitForm initial={b.limit_cents} suggestion={suggestionOf(b.category_id)} onCancel={() => setEditing(null)}
                        onRemove={() => write.mutate({ table: 'budgets', kind: 'delete', id: b.id }, { onSuccess: () => { setEditing(null); toast({ message: 'Limite removido.' }) } })}
                        onSave={async (cents) => {
                          await write.mutateAsync({ table: 'budgets', kind: 'update', id: b.id, values: { limit_cents: cents } })
                          setEditing(null)
                          toast({ message: 'Limite atualizado.' })
                        }} />
                    </div>
                  ) : (
                    <Button variant="ghost" className="w-fit" onClick={() => setEditing(b.id)}>Mudar<span className="sr-only"> limite de {name}</span></Button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {adding && (
        <NewBudget scope={scope} used={used} categories={expenseCats} suggestionOf={suggestionOf} onDone={() => setAdding(false)} />
      )}
    </>
  )

  const side = (
    <>
      <Panel id="orc-resumo" title={`Orçamento de ${monthName}`} icon="pie">
        <Tiles>
          <Tile label="Limites"><Money cents={totals.limit} /></Tile>
          <Tile label="Gasto" tone={total.over ? 'bad' : total.near ? 'warn' : undefined}><Money cents={totals.spent} /></Tile>
        </Tiles>
        {totals.limit > 0 && (
          <>
            <PaceBar pct={total.pct} todayPct={day > 0 && day < days ? total.todayPct : null} tone={total.tone}
              label={`Total: ${Math.round(total.pct)}% dos limites`} />
            <p className="text-sm">
              {Math.round(total.pct)}% usado
              {day > 0 && day < days ? <> com {total.todayPct}% do mês passado: {total.pct > total.todayPct ? <strong className="text-warn">acima do ritmo</strong> : <strong className="text-ok">dentro do ritmo</strong>}.</> : '.'}
            </p>
          </>
        )}
        <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
          <Tile label="No limite" tone="ok">{counts.ok}</Tile>
          <Tile label="Perto" tone="warn">{counts.near}</Tile>
          <Tile label="Passou" tone="bad">{counts.over}</Tile>
          <Tile label="Sem limite">{noLimit}</Tile>
        </dl>
        {!adding && <Button className="w-fit" onClick={() => setAdding(true)}>+ Novo limite</Button>}
      </Panel>
      {suggestions.length > 0 && (
        <Panel id="orc-sugestao" title="Sugestão de limites" icon="sliders" note="pela sua média">
          <ul className="flex flex-col divide-y divide-line text-sm">
            {suggestions.map(({ c, v }) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-1">
                <span className="min-w-0 truncate">{c.name}</span>
                <span className="flex shrink-0 items-center gap-1">
                  <Money cents={v} className="font-semibold" />
                  <Button variant="ghost" disabled={write.isPending} onClick={() => write.mutate(
                    { table: 'budgets', kind: 'insert', values: { scope, category_id: c.id, limit_cents: v } },
                    { onSuccess: () => toast({ message: 'Limite criado.' }), onError: () => toast({ message: 'Não foi possível salvar.' }) },
                  )}>Usar<span className="sr-only"> {formatCents(v)} para {c.name}</span></Button>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  )

  return <TwoCol main={main} side={side} sideLabel="Resumo do orçamento" />
}

function LimitForm({ initial, suggestion, onSave, onCancel, onRemove }: { initial?: number; suggestion: number | null; onSave: (cents: number) => Promise<void>; onCancel: () => void; onRemove?: () => void }) {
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
        {onRemove && <Button type="button" variant="ghost" onClick={onRemove}>Remover limite</Button>}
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
