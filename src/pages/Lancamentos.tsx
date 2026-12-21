import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toTx, useAccounts, useCards, useCategories, useTransactions, type TxRow } from '../data/finance'
import { useViewer } from '../data/viewer'
import { incomeEffect, spendingEffect } from '../domain/rules'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { KIND_LABEL } from '../lib/labels'
import { monthOf, type YearMonth } from '../lib/months'
import { merchantKey } from '../domain/suggest'
import { Money } from '../components/Money'
import { MonthPicker } from '../components/MonthPicker'
import { Notice } from '../components/ui'

type KindFilter = 'all' | 'spending' | 'income' | 'other'
type ScopeFilter = 'all' | 'personal' | 'household'

function signedAmount(t: TxRow): number {
  if (t.kind === 'income' || t.kind === 'refund' || (t.kind === 'settlement' && t.direction === 'in')) return t.amount_cents
  return -t.amount_cents
}

export function Lancamentos() {
  const { meId, readable, nameOf } = useViewer()
  const [params, setParams] = useSearchParams()
  const [owner, setOwner] = useState<string | null>(null)
  const ownerId = owner ?? meId
  const month: YearMonth = params.get('mes') ?? monthOf(todayInSaoPaulo())
  const categoryFilter = params.get('categoria')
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
  const catName = (id: string | null) => categories.data?.find((c) => c.id === id)?.name ?? 'Sem categoria'

  const filtered = useMemo(() => {
    const q = merchantKey(query)
    return (txs.data ?? []).filter((t) => {
      if (monthOf(t.date) !== month) return false
      if (categoryFilter && t.category_id !== categoryFilter) return false
      if (scopeFilter !== 'all' && t.scope !== scopeFilter) return false
      if (kindFilter === 'spending' && t.kind !== 'expense' && t.kind !== 'refund') return false
      if (kindFilter === 'income' && t.kind !== 'income') return false
      if (kindFilter === 'other' && !['transfer', 'card_payment', 'settlement'].includes(t.kind)) return false
      if (q && !merchantKey(t.description).includes(q) && !t.description.toLowerCase().includes(query.toLowerCase())) return false
      return true
    })
  }, [txs.data, month, categoryFilter, scopeFilter, kindFilter, query])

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

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Lançamentos</h1>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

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
                  <li key={t.id}>
                    <Link to={`/lancamentos/${t.id}`} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 hover:bg-paper">
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{t.description}</span>
                        <span className="block truncate text-sm text-muted">
                          {t.kind === 'expense' ? catName(t.category_id) : KIND_LABEL[t.kind]}
                          {' · '}{sourceName(t)}
                          {t.installment_total ? ` · ${t.installment_number}/${t.installment_total}` : ''}
                          {t.outside_average ? ' · fora da média' : ''}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {t.kind === 'transfer'
                          ? <span className="text-muted"><span className="sr-only">transferência de </span><Money cents={t.amount_cents} className="font-medium" /></span>
                          : <Money cents={signedAmount(t)} signed className="font-medium" />}
                        {t.scope === 'household' && (
                          <span className="rounded bg-accent/15 px-1.5 text-xs font-medium text-accent">Casa</span>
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
    </div>
  )
}
