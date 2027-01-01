import { useState, type FormEvent } from 'react'
import { displayName } from '../../domain/cleanName'
import { Link } from 'react-router'
import { useAddComment, useComments, type HouseholdExpense } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { labelOf } from '../../domain/categoryTree'
import { normalizeText } from '../../domain/search'
import { formatDateBR } from '../../lib/dates'
import { formatCents } from '../../lib/money'
import { useMedia } from '../../lib/useMedia'
import { dayHeader } from '../lanc/Lista'
import { Sheet } from '../layout/Sheet'
import { TwoCol } from '../layout/TwoCol'
import { Icon } from '../icons'
import { Money } from '../Money'
import { Button, Notice } from '../ui'
import { Badge, panel } from '../plan/parts'
import type { CasaData } from './useCasa'

type Show = 'todos' | 'comentario' | 'contestados'
export interface CasaFilters { q: string; who: string; cat: string; show: Show }
export const NO_FILTERS: CasaFilters = { q: '', who: '', cat: '', show: 'todos' }

/** Casa › Lançamentos da casa: lista com 💬, conversa (comentar, contestar, resolver; só quem pagou edita) e filtros. */
export function LancamentosCasa({ d, selected, onSelect, filters, setFilters }: {
  d: CasaData; selected: string | null; onSelect: (id: string | null) => void
  filters: CasaFilters; setFilters: (f: CasaFilters) => void
}) {
  const { inMonth, counts, categories, groupOf, name, meId, today } = d
  const wide = useMedia('(min-width: 1024px)')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const Name = (id: string) => { const n = name(id); return n === 'você' ? 'Você' : n }

  const q = normalizeText(filters.q)
  const list = inMonth
    .filter((e) => !filters.who || e.paid_by === filters.who)
    .filter((e) => !filters.cat || (filters.cat === 'none' ? e.category_id === null : groupOf(e.category_id) === filters.cat || e.category_id === filters.cat))
    .filter((e) => filters.show === 'todos' || (filters.show === 'contestados' ? counts?.get(e.transaction_id)?.disputed : (counts?.get(e.transaction_id)?.total ?? 0) > 0))
    .filter((e) => !q || normalizeText(`${e.description} ${labelOf(categories, e.category_id)} ${formatCents(e.amount_cents)}`).includes(q))
    .sort((a, b) => b.date.localeCompare(a.date))
  const current = inMonth.find((e) => e.transaction_id === selected) ?? null
  const active = filters.q !== '' || filters.who !== '' || filters.cat !== '' || filters.show !== 'todos'
  const days = [...new Set(list.map((e) => e.date))]

  const bubble = (e: HouseholdExpense) => {
    const c = counts?.get(e.transaction_id)
    return (
      <span className={`inline-flex items-center gap-1 text-xs ${c?.total ? 'font-semibold text-brand' : 'text-muted'}`}>
        <Icon name="list" size={14} /> {c?.total ? c.total : ''}<span className="sr-only">{c?.total ? ` comentários` : 'sem comentários'}</span>
      </span>
    )
  }
  const open = (id: string) => onSelect(id)

  const table = list.length === 0 ? (
    <Notice tone="info">{inMonth.length === 0 ? 'Nenhum gasto da casa neste mês. Ao lançar, escolha Casa.' : 'Nada com esses filtros.'}</Notice>
  ) : wide ? (
    <section aria-label="Lançamentos da casa" id="lista-casa" className={`${panel} p-0`}>
      <div aria-hidden="true" className="grid grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,9rem)_6rem_7.5rem_3rem] gap-3 rounded-t-3xl border-b border-line bg-card2 px-4 py-2.5 text-xs font-semibold text-muted">
        <span>Data</span><span>Descrição</span><span>Categoria</span><span>Quem pagou</span><span className="text-right">Valor</span><span />
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {list.map((e) => {
          const c = counts?.get(e.transaction_id)
          return (
            <li key={e.transaction_id}>
              <button type="button" onClick={() => open(e.transaction_id)} aria-pressed={selected === e.transaction_id}
                className={`grid min-h-14 w-full grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,9rem)_6rem_7.5rem_3rem] items-center gap-3 px-4 py-2 text-left hover:bg-card2 ${selected === e.transaction_id ? 'bg-card2' : ''}`}>
                <span className="num text-sm font-semibold">{formatDateBR(e.date).slice(0, 5)}</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-semibold">{displayName(e.description)}{e.installment_total ? ` (${e.installment_number}/${e.installment_total})` : ''}</span>
                  {c?.disputed && <Badge tone="warn">Contestado</Badge>}
                </span>
                <span className="truncate text-sm text-muted">{labelOf(categories, e.category_id)}</span>
                <span><Badge tone={e.paid_by === meId ? 'info' : 'muted'}>{Name(e.paid_by)}</Badge></span>
                <Money cents={e.amount_cents} className="text-right font-bold" />
                <span className="flex justify-end">{bubble(e)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  ) : (
    <section aria-label="Lançamentos da casa" id="lista-casa" className={`${panel} gap-0 p-0`}>
      {days.map((day) => {
        const items = list.filter((e) => e.date === day)
        return (
          <div key={day}>
            <h3 className="flex justify-between border-b border-line bg-card2 px-4 py-2 text-xs font-bold tracking-wide text-muted first:rounded-t-3xl">
              <span>{dayHeader(day, today)}</span><Money cents={items.reduce((s, e) => s + e.amount_cents, 0)} />
            </h3>
            <ul className="flex flex-col divide-y divide-line">
              {items.map((e) => {
                const c = counts?.get(e.transaction_id)
                return (
                  <li key={e.transaction_id}>
                    <button type="button" onClick={() => open(e.transaction_id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left">
                      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card2 text-sm font-bold">{Name(e.paid_by).charAt(0)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{displayName(e.description)}</span>
                        <span className="block truncate text-xs text-muted">
                          {labelOf(categories, e.category_id)}{e.installment_total ? ` · parcela ${e.installment_number}/${e.installment_total}` : ''} · {Name(e.paid_by)} pagou
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-0.5">
                        <Money cents={e.amount_cents} className="font-bold" />
                        <span className="flex items-center gap-1">{c?.total ? bubble(e) : null}{c?.disputed && <Badge tone="warn">Contestado</Badge>}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </section>
  )

  const filtersBox = <Filtros d={d} filters={filters} setFilters={setFilters} />

  const main = (
    <>
      {!wide && (
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Buscar nos gastos da casa</span>
            <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Buscar"
              className="min-h-11 w-full rounded-full border border-line bg-card pl-10 pr-3" />
          </label>
          <Button variant="secondary" onClick={() => setFiltersOpen(true)}>
            <Icon name="sliders" size={18} /> Filtros{active && <span className="sr-only"> (ativos)</span>}
          </Button>
        </div>
      )}
      {table}
    </>
  )

  const side = (
    <>
      {current && <section className={panel} aria-labelledby="conversa-t"><Conversa expense={current} d={d} titleId="conversa-t" /></section>}
      {!current && <p className="rounded-3xl bg-card p-4 text-sm text-muted shadow-[var(--shadow-soft)]">Clique num gasto para ver a conversa, comentar ou contestar.</p>}
      <section className={panel} aria-label="Filtros">{filtersBox}</section>
    </>
  )

  return (
    <>
      {wide ? <TwoCol main={main} side={side} sideLabel="Conversa e filtros" /> : main}
      {!wide && (
        <>
          <Sheet open={current !== null} onClose={() => onSelect(null)} title={current?.description ?? 'Conversa'}>
            {current && <Conversa expense={current} d={d} />}
          </Sheet>
          <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filtros">
            {filtersBox}
            <Button className="mt-3 w-full" onClick={() => setFiltersOpen(false)}>Ver {list.length} {list.length === 1 ? 'gasto' : 'gastos'}</Button>
          </Sheet>
        </>
      )}
    </>
  )
}

function Filtros({ d, filters, setFilters }: { d: CasaData; filters: CasaFilters; setFilters: (f: CasaFilters) => void }) {
  const { people, meId, categories, inMonth, groupOf } = d
  const wide = useMedia('(min-width: 1024px)')
  const groups = [...new Set(inMonth.map((e) => groupOf(e.category_id)))]
  const seg = (on: boolean) => `min-h-10 min-w-0 rounded-full px-1.5 text-sm font-semibold ${on ? 'bg-brand text-brand-ink' : 'text-muted'}`
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-bold"><Icon name="sliders" size={18} /> Filtros</h2>
        <button type="button" className="min-h-11 px-2 font-semibold text-brand" onClick={() => setFilters(NO_FILTERS)}>Limpar</button>
      </div>
      {wide && (
        <label className="relative">
          <span className="sr-only">Buscar nos gastos da casa</span>
          <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} placeholder="Buscar"
            className="min-h-11 w-full rounded-full border border-line bg-card pl-10 pr-3" />
        </label>
      )}
      <div role="radiogroup" aria-label="Quem pagou" className="flex rounded-full bg-card2 p-1">
        {[{ id: '', label: 'Todos' }, ...people.map((p) => ({ id: p.id, label: p.id === meId ? 'Você' : p.name }))].map((o) => (
          <button key={o.id || 'all'} type="button" role="radio" aria-checked={filters.who === o.id} className={seg(filters.who === o.id)}
            onClick={() => setFilters({ ...filters, who: o.id })}>{o.label}</button>
        ))}
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Categoria</span>
        <select className="min-h-11 rounded-xl border border-line bg-card px-3" value={filters.cat} onChange={(e) => setFilters({ ...filters, cat: e.target.value })}>
          <option value="">Todas</option>
          {groups.map((g) => <option key={g ?? 'none'} value={g ?? 'none'}>{g ? labelOf(categories, g) : 'Sem categoria'}</option>)}
        </select>
      </label>
      <div role="radiogroup" aria-label="Mostrar" className="grid grid-cols-3 rounded-full bg-card2 p-1">
        {([['todos', 'Todos'], ['comentario', 'Com comentário'], ['contestados', 'Contestados']] as const).map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={filters.show === k} className={`${seg(filters.show === k)} leading-tight`}
            onClick={() => setFilters({ ...filters, show: k })}>{label}</button>
        ))}
      </div>
    </div>
  )
}

/** Conversa de um gasto da casa. Só quem pagou edita; o outro comenta ou contesta. */
function Conversa({ expense, d, titleId }: { expense: HouseholdExpense; d: CasaData; titleId?: string }) {
  const { meId, nameOf } = useViewer()
  const comments = useComments(expense.transaction_id)
  const add = useAddComment()
  const [body, setBody] = useState('')
  const disputed = (comments.data ?? []).reduce<boolean>((x, c) => (c.kind === 'dispute' ? true : c.kind === 'resolved' ? false : x), false)
  const mine = expense.paid_by === meId
  const who = (id: string) => (id === meId ? 'Você' : nameOf(id))

  function send(e: FormEvent, kind: 'comment' | 'dispute' | 'resolved') {
    e.preventDefault()
    const text = body.trim() || (kind === 'resolved' ? 'Resolvido.' : '')
    if (!text) return
    add.mutate({ transaction_id: expense.transaction_id, body: text, kind }, { onSuccess: () => setBody('') })
  }

  return (
    <div className="flex flex-col gap-3">
      {titleId && (
        <div className="flex items-start justify-between gap-2">
          <h2 id={titleId} className="flex items-center gap-2 font-bold"><Icon name="list" size={18} /> {expense.description}</h2>
          {disputed && <Badge tone="warn">Contestado</Badge>}
        </div>
      )}
      <p className="text-xs text-muted">
        {formatDateBR(expense.date).slice(0, 5)} · <Money cents={expense.amount_cents} /> · {mine ? 'pago por você' : `${who(expense.paid_by)} pagou`} · {labelOf(d.categories, expense.category_id)}
      </p>
      {!titleId && disputed && <Badge tone="warn">Contestado</Badge>}
      {comments.isPending ? <p className="text-sm">Carregando…</p> : (comments.data ?? []).length === 0 ? (
        <p className="text-sm text-muted">Nenhum comentário ainda.</p>
      ) : (
        <ul aria-label="Mensagens da conversa" className="flex flex-col gap-2">
          {(comments.data ?? []).map((c) => (
            <li key={c.id} className={`rounded-2xl p-3 text-sm ${c.kind === 'dispute' ? 'bg-warn-bg' : c.kind === 'resolved' ? 'bg-ok-bg' : c.author_id === meId ? 'bg-brand/10' : 'bg-card2'}`}>
              <strong>{who(c.author_id)}</strong>
              <span className="text-muted">{c.kind === 'dispute' ? ' contestou' : c.kind === 'resolved' ? ' resolveu' : ''} · {formatDateBR(c.created_at.slice(0, 10)).slice(0, 5)}</span>
              <span className="block">{c.body}</span>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => send(e, 'comment')} className="flex flex-col gap-2">
        <label className="sr-only" htmlFor={`c-${expense.transaction_id}`}>Comentário</label>
        <input id={`c-${expense.transaction_id}`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={500}
          placeholder="Escreva um comentário" className="min-h-11 rounded-full border border-line bg-card px-4" />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!body.trim() || add.isPending}>Comentar</Button>
          {!mine && !disputed && (
            <Button type="button" variant="secondary" disabled={!body.trim() || add.isPending} onClick={(e) => send(e, 'dispute')}>Contestar</Button>
          )}
          {disputed && <Button type="button" variant="secondary" disabled={add.isPending} onClick={(e) => send(e, 'resolved')}>Marcar como resolvido</Button>}
          {mine && <Link to={`/lancamentos/${expense.transaction_id}`} className="inline-flex min-h-11 items-center rounded-full px-4 font-semibold text-brand hover:bg-card2">Editar lançamento</Link>}
        </div>
      </form>
      <p className="text-xs text-muted">Só quem pagou edita. O outro comenta ou contesta.</p>
    </div>
  )
}
