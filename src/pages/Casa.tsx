import { useMemo, useState, type FormEvent } from 'react'
import { labelOf } from '../domain/categoryTree'
import { Link, useSearchParams } from 'react-router'
import { AcertoCasa } from '../components/AcertoCasa'
import { useAddComment, useCategories, useCommentCounts, useComments, useHouseholdExpenses, type HouseholdExpense } from '../data/finance'
import { useViewer } from '../data/viewer'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { monthOf, type YearMonth } from '../lib/months'
import { Money } from '../components/Money'
import { MonthPicker } from '../components/MonthPicker'
import { Button, Notice } from '../components/ui'

function Comments({ expense }: { expense: HouseholdExpense }) {
  const { meId, nameOf } = useViewer()
  const comments = useComments(expense.transaction_id)
  const add = useAddComment()
  const [body, setBody] = useState('')
  const disputed = (comments.data ?? []).reduce<boolean>((d, c) => (c.kind === 'dispute' ? true : c.kind === 'resolved' ? false : d), false)

  function send(e: FormEvent, kind: 'comment' | 'dispute' | 'resolved') {
    e.preventDefault()
    const text = body.trim() || (kind === 'resolved' ? 'Resolvido.' : '')
    if (!text) return
    add.mutate({ transaction_id: expense.transaction_id, body: text, kind }, { onSuccess: () => setBody('') })
  }

  return (
    <div className="flex flex-col gap-3 border-t border-line px-4 py-3">
      {comments.isPending ? <p className="text-sm">Carregando…</p> : (comments.data ?? []).length === 0 ? (
        <p className="text-sm text-muted">Nenhum comentário.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {(comments.data ?? []).map((c) => (
            <li key={c.id} className="text-sm">
              <strong>{c.author_id === meId ? 'Você' : nameOf(c.author_id)}</strong>
              {c.kind === 'dispute' && <span className="ml-1 rounded bg-warn/15 px-1 text-xs text-warn">contestou</span>}
              {c.kind === 'resolved' && <span className="ml-1 rounded bg-ok/15 px-1 text-xs text-ok">resolvido</span>}
              : {c.body}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => send(e, 'comment')} className="flex flex-col gap-2">
        <label className="sr-only" htmlFor={`c-${expense.transaction_id}`}>Comentário</label>
        <input id={`c-${expense.transaction_id}`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={500}
          placeholder="Escreva um comentário" className="min-h-11 rounded-lg border border-line bg-paper px-3" />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="secondary" disabled={!body.trim() || add.isPending}>Comentar</Button>
          {expense.paid_by !== meId && !disputed && (
            <Button type="button" variant="ghost" disabled={!body.trim()} onClick={(e) => send(e, 'dispute')}>Contestar</Button>
          )}
          {disputed && <Button type="button" variant="ghost" onClick={(e) => send(e, 'resolved')}>Marcar como resolvido</Button>}
        </div>
      </form>
    </div>
  )
}

export function Casa() {
  const { meId, people, nameOf } = useViewer()
  const [params, setParams] = useSearchParams()
  const month: YearMonth = params.get('mes') ?? monthOf(todayInSaoPaulo())
  const categoryFilter = params.get('categoria')
  const setMonth = (m: YearMonth) => {
    const next = new URLSearchParams(params)
    next.set('mes', m)
    setParams(next, { replace: true })
  }
  const [open, setOpen] = useState<string | null>(null)
  const expenses = useHouseholdExpenses()
  const categories = useCategories()
  const counts = useCommentCounts()
  const catName = (id: string | null) => labelOf(categories.data ?? [], id)

  const allInMonth = useMemo(() => (expenses.data ?? []).filter((e) => monthOf(e.date) === month), [expenses.data, month])
  const inMonth = categoryFilter ? allInMonth.filter((e) => (e.category_id ?? 'none') === categoryFilter) : allInMonth
  const total = allInMonth.reduce((s, e) => s + e.amount_cents, 0)
  const byPayer = people.map((p) => ({ person: p, cents: allInMonth.filter((e) => e.paid_by === p.id).reduce((s, e) => s + e.amount_cents, 0) }))
  const byCategory = useMemo(() => {
    const m = new Map<string | null, number>()
    for (const e of allInMonth) m.set(e.category_id, (m.get(e.category_id) ?? 0) + e.amount_cents)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [allInMonth])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight">Casa</h1>
        <MonthPicker value={month} onChange={setMonth} />
      </div>
      <p className="text-sm text-muted">
        Gastos marcados como Casa, visíveis para os dois. Aqui aparecem só data, descrição, valor, categoria, parcela e quem pagou.
      </p>

      {expenses.isPending ? <p aria-live="polite">Carregando…</p> : expenses.isError ? (
        <Notice tone="bad">Não foi possível carregar. <button className="underline" onClick={() => void expenses.refetch()}>Tentar de novo</button></Notice>
      ) : (
        <>
          <section aria-labelledby="resumo-casa" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <h2 id="resumo-casa" className="sr-only">Resumo do mês</h2>
            <div className="col-span-2 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4 sm:col-span-1">
              <p className="text-sm text-muted">Total da casa no mês</p>
              <p className="text-2xl font-semibold"><Money cents={total} /></p>
            </div>
            {byPayer.map(({ person, cents }) => (
              <div key={person.id} className="rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4">
                <p className="text-sm text-muted">Pago por {person.id === meId ? 'você' : person.name}</p>
                <p className="text-xl font-semibold sm:text-2xl"><Money cents={cents} /></p>
              </div>
            ))}
          </section>
          <AcertoCasa month={month} />

          {byCategory.length > 0 && (
            <section aria-labelledby="por-categoria">
              <h2 id="por-categoria" className="mb-2 font-semibold">Por categoria</h2>
              <table className="w-full text-sm">
                <thead className="sr-only"><tr><th>Categoria</th><th>Valor</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {byCategory.map(([cat, cents]) => (
                    <tr key={cat ?? 'none'}>
                      <td className="py-2">
                        <Link className="underline-offset-2 hover:underline" to={`/casa?mes=${month}&categoria=${cat ?? 'none'}#lista-casa`}>{catName(cat)}</Link>
                      </td>
                      <td className="py-2 text-right"><Money cents={cents} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section aria-labelledby="lista-casa">
            <h2 id="lista-casa" className="mb-2 font-semibold">Lançamentos da casa</h2>
            {categoryFilter && (
              <p className="mb-2 text-sm">
                Filtrando por <strong>{catName(categoryFilter === 'none' ? null : categoryFilter)}</strong>.{' '}
                <button className="underline" onClick={() => { const n = new URLSearchParams(params); n.delete('categoria'); setParams(n) }}>Limpar</button>
              </p>
            )}
            {inMonth.length === 0 ? (
              <Notice tone="info">
                Nenhum gasto da casa neste mês. Ao lançar, escolha <strong>Casa (50/50)</strong>.{' '}
                <Link to="/novo" className="underline">Lançar agora</Link>
              </Notice>
            ) : (
              <ul className="flex flex-col gap-2">
                {inMonth.map((e) => {
                  const c = counts.data?.get(e.transaction_id)
                  const mine = e.paid_by === meId
                  return (
                    <li key={e.transaction_id} className="rounded-3xl bg-card shadow-[var(--shadow-soft)]">
                      <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{e.description}</p>
                          <p className="truncate text-sm text-muted">
                            {formatDateBR(e.date)} · {catName(e.category_id)} · pago por {mine ? 'você' : nameOf(e.paid_by)}
                            {e.installment_total ? ` · ${e.installment_number}/${e.installment_total}` : ''}
                            {e.amount_cents < 0 ? ' · estorno' : ''}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <Money cents={e.amount_cents} className="font-medium" />
                          {c?.disputed && <span className="rounded bg-warn/15 px-1.5 text-xs font-medium text-warn">contestado</span>}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1 px-2 pb-2">
                        <Button variant="ghost" aria-expanded={open === e.transaction_id}
                          onClick={() => setOpen(open === e.transaction_id ? null : e.transaction_id)}>
                          Comentários{c?.total ? ` (${c.total})` : ''}
                        </Button>
                        {mine && <Link to={`/lancamentos/${e.transaction_id}`} className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm hover:bg-card2">Editar</Link>}
                      </div>
                      {open === e.transaction_id && <Comments expense={e} />}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}
