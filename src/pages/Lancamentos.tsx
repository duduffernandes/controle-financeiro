import { useMemo, useState } from 'react'
import { CategoryOptions } from '../components/CategorySelect'
import { labelOf } from '../domain/categoryTree'
import { Link, useSearchParams } from 'react-router'
import { toTx, useAccounts, useBulkUpdate, useCards, useCategories, useTransactions, type TxRow } from '../data/finance'
import { useViewer } from '../data/viewer'
import { incomeEffect, spendingEffect } from '../domain/rules'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { KIND_LABEL } from '../lib/labels'
import { monthOf, type YearMonth } from '../lib/months'
import { merchantKey } from '../domain/suggest'
import { Money } from '../components/Money'
import { MonthPicker } from '../components/MonthPicker'
import { Button, Notice } from '../components/ui'
import { useToast } from '../components/Toast'

type KindFilter = 'all' | 'spending' | 'income' | 'other'
type ScopeFilter = 'all' | 'personal' | 'household'

function signedAmount(t: TxRow): number {
  if (t.kind === 'income' || t.kind === 'refund' || (t.kind === 'settlement' && t.direction === 'in')) return t.amount_cents
  return -t.amount_cents
}

export function Lancamentos() {
  const { meId, readable, nameOf, canEdit } = useViewer()
  const bulk = useBulkUpdate()
  const toast = useToast()
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [params, setParams] = useSearchParams()
  const [owner, setOwner] = useState<string | null>(null)
  const ownerId = owner ?? meId
  const month: YearMonth = params.get('mes') ?? monthOf(todayInSaoPaulo())
  const categoryFilter = params.get('categoria')
  const reviewOnly = params.get('revisar') === '1'
  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')

  const txs = useTransactions(ownerId)
  const accounts = useAccounts(ownerId)
  const cards = useCards(ownerId)
  const categories = useCategories()

  const sourceName = (t: TxRow) => {
    if (t.card_id) return cards.data?.find((c) => c.id === t.card_id)?.nickname ?? 'Cartão'
    return accounts.data?.find((a) => a.id === t.account_id)?.nickname ?? 'Conta'
  }
  const catName = (id: string | null) => labelOf(categories.data ?? [], id)

  const filtered = useMemo(() => {
    const q = merchantKey(query)
    return (txs.data ?? []).filter((t) => {
      if (reviewOnly) {
        if (!t.needs_review) return false
      } else if (monthOf(t.date) !== month) return false
      if (categoryFilter && t.category_id !== categoryFilter) return false
      if (scopeFilter !== 'all' && t.scope !== scopeFilter) return false
      if (kindFilter === 'spending' && t.kind !== 'expense' && t.kind !== 'refund') return false
      if (kindFilter === 'income' && t.kind !== 'income') return false
      if (kindFilter === 'other' && !['transfer', 'card_payment', 'settlement'].includes(t.kind)) return false
      if (q && !merchantKey(t.description).includes(q) && !t.description.toLowerCase().includes(query.toLowerCase())) return false
      return true
    })
  }, [txs.data, month, categoryFilter, scopeFilter, kindFilter, query, reviewOnly])

  const totals = useMemo(() => {
    let spending = 0
    let income = 0
    for (const r of filtered) {
      const t = toTx(r)
      spending += spendingEffect(t)
      income += incomeEffect(t)
    }
    return { spending, income }
  }, [filtered])

  const byDate = useMemo(() => {
    const groups = new Map<string, TxRow[]>()
    for (const t of filtered) groups.set(t.date, [...(groups.get(t.date) ?? []), t])
    return [...groups.entries()]
  }, [filtered])

  const setMonth = (m: YearMonth) => {
    const next = new URLSearchParams(params)
    next.set('mes', m)
    setParams(next, { replace: true })
  }

  const viewingOther = ownerId !== meId
  const editable = ownerId !== null && canEdit(ownerId)
  const toReview = (txs.data ?? []).filter((t) => t.needs_review).length
  const setReview = (on: boolean) => {
    const next = new URLSearchParams(params)
    if (on) next.set('revisar', '1')
    else next.delete('revisar')
    setParams(next, { replace: true })
  }
  const toggle = (id: string, on: boolean) => setSelected((old) => {
    const n = new Set(old)
    if (on) n.add(id)
    else n.delete(id)
    return n
  })
  const selectedRows = (txs.data ?? []).filter((t) => selected.has(t.id))

  async function applyBulk(patch: Parameters<typeof bulk.mutateAsync>[0]['patch'], rows: TxRow[], message: string) {
    if (rows.length === 0) return toast({ message: 'Nenhum lançamento selecionado aceita essa mudança.' })
    try {
      await bulk.mutateAsync({ ids: rows.map((r) => r.id), patch })
      toast({ message: `${message} (${rows.length}).` })
      setSelected(new Set())
    } catch {
      toast({ message: 'Não foi possível alterar.' })
    }
  }
  const spendingRows = selectedRows.filter((t) => t.kind === 'expense' || t.kind === 'refund')

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Lançamentos</h1>
        {!reviewOnly && <MonthPicker value={month} onChange={setMonth} />}
      </div>

      <div className="flex flex-wrap gap-2">
        {!viewingOther && (
          <Link to="/importar" className="inline-flex min-h-11 items-center rounded-lg border border-line bg-card px-4 font-medium hover:bg-paper">
            Importar extrato
          </Link>
        )}
        {(toReview > 0 || reviewOnly) && (
          <button type="button" aria-pressed={reviewOnly} onClick={() => setReview(!reviewOnly)}
            className={`min-h-11 rounded-lg border px-4 font-medium ${reviewOnly ? 'border-brand bg-brand text-brand-ink' : 'border-warn/50 bg-warn/10'}`}>
            {reviewOnly ? 'Voltar ao mês' : `A revisar (${toReview})`}
          </button>
        )}
        {editable && (
          <Button variant="secondary" aria-pressed={selecting} onClick={() => { setSelecting(!selecting); setSelected(new Set()) }}>
            {selecting ? 'Terminar seleção' : 'Selecionar vários'}
          </Button>
        )}
      </div>
      {reviewOnly && <Notice tone="info">Lançamentos importados sem categoria. Escolha a categoria (um a um ou selecionando vários) e eles saem desta lista.</Notice>}

      {readable.length > 0 && meId && (
        <div role="radiogroup" aria-label="De quem" className="inline-flex w-fit rounded-xl border border-line bg-card p-1">
          {[{ id: meId, name: 'Meus' }, ...readable.map((p) => ({ id: p.id, name: p.name }))].map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={ownerId === p.id}
              onClick={() => setOwner(p.id === meId ? null : p.id)}
              className={`min-h-11 rounded-lg px-4 text-sm ${ownerId === p.id ? 'bg-brand text-brand-ink' : ''}`}>
              {p.name}
            </button>
          ))}
        </div>
      )}
      {viewingOther && ownerId && (
        <Notice tone="info">Você está vendo os lançamentos pessoais de {nameOf(ownerId)}.</Notice>
      )}

      <dl className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="rounded-xl border border-line bg-card p-3">
          <dt className="text-sm text-muted">Gastos no mês</dt>
          <dd className="text-xl font-semibold"><Money cents={totals.spending} /></dd>
        </div>
        <div className="rounded-xl border border-line bg-card p-3">
          <dt className="text-sm text-muted">Receitas no mês</dt>
          <dd className="text-xl font-semibold"><Money cents={totals.income} /></dd>
        </div>
      </dl>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="flex grow flex-col gap-1">
          <span className="text-sm font-medium">Buscar</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Descrição"
            className="min-h-11 rounded-lg border border-line bg-card px-3 text-base" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Tipo</span>
          <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as KindFilter)}
            className="min-h-11 rounded-lg border border-line bg-card px-3">
            <option value="all">Todos</option>
            <option value="spending">Gastos e estornos</option>
            <option value="income">Receitas</option>
            <option value="other">Transferências, faturas e acertos</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Pessoal ou Casa</span>
          <select value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value as ScopeFilter)}
            className="min-h-11 rounded-lg border border-line bg-card px-3">
            <option value="all">Todos</option>
            <option value="personal">Pessoal</option>
            <option value="household">Casa</option>
          </select>
        </label>
      </div>
      {categoryFilter && (
        <p className="text-sm">
          Filtrando por <strong>{catName(categoryFilter)}</strong>.{' '}
          <button className="underline" onClick={() => { const n = new URLSearchParams(params); n.delete('categoria'); setParams(n) }}>
            Limpar
          </button>
        </p>
      )}

      {txs.isPending ? (
        <p aria-live="polite">Carregando…</p>
      ) : txs.isError ? (
        <Notice tone="bad">Não foi possível carregar. <button className="underline" onClick={() => void txs.refetch()}>Tentar de novo</button></Notice>
      ) : byDate.length === 0 ? (
        <Notice tone="info">
          Nenhum lançamento neste mês com esses filtros.{' '}
          {!viewingOther && <Link to="/novo" className="underline">Fazer um lançamento</Link>}
        </Notice>
      ) : (
        <ol className="flex flex-col gap-4">
          {byDate.map(([date, items]) => (
            <li key={date}>
              <h2 className="mb-1 text-sm font-medium text-muted">{formatDateBR(date)}</h2>
              <ul className="divide-y divide-line rounded-xl border border-line bg-card">
                {items.map((t) => (
                  <li key={t.id} className="flex items-center">
                    {selecting && (
                      <input type="checkbox" className="ml-4 size-5 shrink-0" aria-label={`Selecionar ${t.description}`}
                        checked={selected.has(t.id)} onChange={(e) => toggle(t.id, e.target.checked)} />
                    )}
                    <Link to={`/lancamentos/${t.id}`} className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 px-4 py-2 hover:bg-paper"
                      onClick={(e) => { if (selecting) { e.preventDefault(); toggle(t.id, !selected.has(t.id)) } }}>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{t.description}</span>
                        <span className="block truncate text-sm text-muted">
                          {t.kind === 'expense' ? catName(t.category_id) : KIND_LABEL[t.kind]}
                          {' · '}{sourceName(t)}
                          {t.installment_total ? ` · ${t.installment_number}/${t.installment_total}` : ''}
                          {t.outside_average ? ' · fora da média' : ''}
                          {t.needs_review ? ' · a revisar' : ''}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {t.kind === 'transfer'
                          ? <span className="text-muted"><span className="sr-only">transferência de </span><Money cents={t.amount_cents} className="font-medium" /></span>
                          : <Money cents={signedAmount(t)} signed className="font-medium" />}
                        {t.scope === 'household' && (
                          <span className="rounded bg-accent/15 px-1.5 text-xs font-medium text-ink">Casa</span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {selecting && selected.size > 0 && (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-paper p-2 text-sm shadow md:bottom-2">
          <span className="font-medium">{selected.size} selecionado(s):</span>
          <select className="min-h-11 rounded-lg border border-line bg-card px-3" aria-label="Mudar categoria dos selecionados" defaultValue=""
            onChange={(e) => {
              const id = e.target.value
              e.target.value = ''
              const cat = categories.data?.find((c) => c.id === id)
              if (!cat) return
              const rows = selectedRows.filter((t) => (cat.kind === 'income' ? t.kind === 'income' : t.kind === 'expense' || t.kind === 'refund'))
              void applyBulk({ category_id: id, needs_review: false }, rows, `Categoria “${catName(cat.id)}” aplicada`)
            }}>
            <option value="">Mudar categoria…</option>
            <CategoryOptions categories={categories.data ?? []} kind="expense" />
            <CategoryOptions categories={categories.data ?? []} kind="income" suffix=" (receita)" />
          </select>
          <Button variant="secondary" disabled={bulk.isPending} onClick={() => void applyBulk({ scope: 'household' }, spendingRows, 'Marcados como Casa')}>Marcar Casa</Button>
          <Button variant="secondary" disabled={bulk.isPending} onClick={() => void applyBulk({ scope: 'personal' }, spendingRows, 'Marcados como Pessoal')}>Marcar Pessoal</Button>
          <Button variant="secondary" disabled={bulk.isPending} onClick={() => void applyBulk({ needs_review: false }, selectedRows, 'Marcados como revisados')}>Já revisei</Button>
        </div>
      )}
    </div>
  )
}
