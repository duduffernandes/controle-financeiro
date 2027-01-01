import type { PersonRow } from '../../data/people'
import { useState } from 'react'
import type { CardRow, Category } from '../../data/finance'
import { buildTree } from '../../domain/categoryTree'
import type { Origin } from '../../domain/ledgerView'
import { formatDateBR } from '../../lib/dates'
import { Icon } from '../icons'

export type KindFilter = 'all' | 'spending' | 'income' | 'other'
export type ScopeFilter = 'all' | 'personal' | 'household'

/** Filtros guardados na tela (os da URL — origem, cartão, categoria — vêm à parte). */
export interface FiltroState { query: string; from: string; to: string; kind: KindFilter; scope: ScopeFilter; uncat: boolean; parcelados: boolean
  /** "A receber": 'all', 'others' (de qualquer pessoa) ou o id de uma pessoa */
  person: string }
export const NO_FILTERS: FiltroState = { query: '', from: '', to: '', kind: 'all', scope: 'all', uncat: false, parcelados: false, person: 'all' }

export interface FiltrosProps {
  value: FiltroState
  onChange: (patch: Partial<FiltroState>) => void
  origin: Origin
  setOrigin: (o: Origin) => void
  cards: CardRow[]
  cardFilter: string | null
  setCard: (id: string | null) => void
  categoryFilter: string | null
  setCategory: (id: string | null) => void
  categories: Category[]
  onClear: () => void
  /** Pessoas de "A receber" (o filtro "De quem" só aparece se houver alguma) */
  people?: readonly PersonRow[]
}

const KIND_TEXT: Record<KindFilter, string> = { all: 'Todos', spending: 'Gastos e reembolsos', income: 'Receitas', other: 'Transferências, faturas e acertos' }
const SCOPE_TEXT: Record<ScopeFilter, string> = { all: 'Todos', personal: 'Pessoal', household: 'Casa' }
const ORIGINS: readonly [Origin, string, string][] = [['all', 'Tudo', ''], ['account', 'Conta', ' corrente'], ['cards', 'Cartões', '']]
const field = 'flex min-h-11 items-center justify-between gap-2 rounded-2xl border border-line bg-card px-3'
const select = 'min-w-0 flex-1 bg-transparent text-right text-sm font-semibold outline-none'

/** Busca da lista (no computador fica dentro dos filtros; no celular, em cima da lista). */
export function Busca({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  return (
    <label className="relative flex w-full min-w-0 items-center">
      <span className="sr-only">Buscar</span>
      <Icon name="search" size={18} className="pointer-events-none absolute left-3 text-muted" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Buscar loja, valor, categoria"
        className="min-h-11 w-full rounded-full border border-line bg-card pl-9 pr-3 text-base" />
    </label>
  )
}

/** Quantos filtros estão ligados (o número do botão "Filtros"). */
export function activeCount(v: FiltroState, origin: Origin, cardFilter: string | null, categoryFilter: string | null): number {
  return [v.from !== '' || v.to !== '', v.kind !== 'all', v.scope !== 'all', v.uncat, v.parcelados, v.person !== 'all', origin !== 'all', cardFilter !== null, categoryFilter !== null].filter(Boolean).length
}

/** Campos dos filtros: Origem, Cartão, Tipo, Pessoal ou Casa, Categoria, Só sem categoria e Período. */
export function CamposFiltro(p: FiltrosProps) {
  const { value: v, onChange } = p
  const [dates, setDates] = useState(v.from !== '' || v.to !== '')
  const groups = buildTree(p.categories.filter((c) => c.kind === 'expense' && !c.archived))
  const incomeGroups = buildTree(p.categories.filter((c) => c.kind === 'income' && !c.archived))
  const activeCards = p.cards.filter((c) => !c.archived)
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <div role="radiogroup" aria-label="Origem" className="grid grid-cols-3 rounded-full bg-card2 p-1">
        {ORIGINS.map(([k, label, sr]) => (
          <button key={k} type="button" role="radio" aria-checked={p.origin === k} onClick={() => p.setOrigin(k)}
            className={`min-h-10 rounded-full px-1 text-sm font-semibold ${p.origin === k ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted'}`}>{label}{sr && <span className="sr-only">{sr}</span>}</button>
        ))}
      </div>
      {p.origin === 'cards' && activeCards.length > 1 && (
        <label className={field}>
          <span className="text-sm text-muted">Cartão</span>
          <select className={select} value={p.cardFilter ?? ''} onChange={(e) => p.setCard(e.target.value || null)}>
            <option value="">Todos os cartões</option>
            {activeCards.map((c) => <option key={c.id} value={c.id}>{c.nickname}</option>)}
          </select>
        </label>
      )}
      <label className={field}>
        <span className="text-sm text-muted">Tipo</span>
        <select className={select} value={v.kind} onChange={(e) => onChange({ kind: e.target.value as KindFilter })}>
          {(Object.keys(KIND_TEXT) as KindFilter[]).map((k) => <option key={k} value={k}>{KIND_TEXT[k]}</option>)}
        </select>
      </label>
      <label className={field}>
        <span className="text-sm text-muted">Pessoal ou Casa</span>
        <select className={select} value={v.scope} onChange={(e) => onChange({ scope: e.target.value as ScopeFilter })}>
          {(Object.keys(SCOPE_TEXT) as ScopeFilter[]).map((k) => <option key={k} value={k}>{SCOPE_TEXT[k]}</option>)}
        </select>
      </label>
      {(p.people?.length ?? 0) > 0 && (
        <label className={field}>
          <span className="text-sm text-muted">De quem</span>
          <select className={select} value={v.person} onChange={(e) => onChange({ person: e.target.value })}>
            <option value="all">Todos</option>
            <option value="others">De outras pessoas</option>
            {(p.people ?? []).filter((x) => !x.archived || x.id === v.person).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
      )}
      <label className={field}>
        <span className="text-sm text-muted">Categoria</span>
        <select className={select} value={p.categoryFilter ?? ''} onChange={(e) => p.setCategory(e.target.value || null)}>
          <option value="">Todas</option>
          <optgroup label="Gastos">{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</optgroup>
          <optgroup label="Receitas">{incomeGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</optgroup>
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-2 px-1 text-sm">
        <input type="checkbox" className="size-5" checked={v.uncat} onChange={(e) => onChange({ uncat: e.target.checked })} />
        Só sem categoria
      </label>
      <label className="-mt-2 flex min-h-11 items-center gap-2 px-1 text-sm">
        <input type="checkbox" className="size-5" checked={v.parcelados} onChange={(e) => onChange({ parcelados: e.target.checked })} />
        Só compras parceladas
      </label>
      <label className={field}>
        <span className="text-sm text-muted">Período</span>
        <select className={select} value={dates ? 'datas' : 'mes'}
          onChange={(e) => { const on = e.target.value === 'datas'; setDates(on); if (!on) onChange({ from: '', to: '' }) }}>
          <option value="mes">{p.origin === 'cards' ? 'Só esta fatura' : 'Só este mês'}</option>
          <option value="datas">Escolher datas</option>
        </select>
      </label>
      {dates && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-medium">De</span>
            <input type="date" value={v.from} onChange={(e) => onChange({ from: e.target.value })} className="min-h-11 min-w-0 rounded-xl border border-line bg-card px-2 text-base" />
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-medium">Até</span>
            <input type="date" value={v.to} min={v.from || undefined} onChange={(e) => onChange({ to: e.target.value })} className="min-h-11 min-w-0 rounded-xl border border-line bg-card px-2 text-base" />
          </label>
        </div>
      )}
    </div>
  )
}

/** Os filtros ligados como pílulas com ×, para tirar um de cada vez (celular). */
export function ChipsFiltro(p: FiltrosProps & { catName: (id: string) => string }) {
  const v = p.value
  const chips: { key: string; label: string; off: () => void }[] = []
  if (p.origin !== 'all') chips.push({ key: 'o', label: p.origin === 'cards' ? 'Cartões' : 'Conta corrente', off: () => p.setOrigin('all') })
  if (p.cardFilter) chips.push({ key: 'c', label: p.cards.find((c) => c.id === p.cardFilter)?.nickname ?? 'Cartão', off: () => p.setCard(null) })
  if (v.kind !== 'all') chips.push({ key: 'k', label: KIND_TEXT[v.kind], off: () => p.onChange({ kind: 'all' }) })
  if (v.scope !== 'all') chips.push({ key: 's', label: SCOPE_TEXT[v.scope], off: () => p.onChange({ scope: 'all' }) })
  if (p.categoryFilter) chips.push({ key: 'g', label: p.catName(p.categoryFilter), off: () => p.setCategory(null) })
  if (v.uncat) chips.push({ key: 'u', label: 'Sem categoria', off: () => p.onChange({ uncat: false }) })
  if (v.person !== 'all') chips.push({ key: 'pe', label: v.person === 'others' ? 'De outras pessoas' : `De ${p.people?.find((x) => x.id === v.person)?.name ?? 'pessoa'}`, off: () => p.onChange({ person: 'all' }) })
  if (v.parcelados) chips.push({ key: 'pc', label: 'Parceladas', off: () => p.onChange({ parcelados: false }) })
  if (v.from || v.to) chips.push({ key: 'p', label: `${v.from ? formatDateBR(v.from) : 'Início'} a ${v.to ? formatDateBR(v.to) : 'hoje'}`, off: () => p.onChange({ from: '', to: '' }) })
  if (chips.length === 0) return null
  return (
    <ul aria-label="Filtros ligados" className="flex flex-wrap items-center gap-1.5">
      {chips.map((c) => (
        <li key={c.key}>
          <button type="button" onClick={c.off} aria-label={`Tirar o filtro ${c.label}`}
            className="inline-flex min-h-9 items-center gap-1 rounded-full bg-card2 px-3 text-xs font-semibold text-brand">
            {c.label}<Icon name="x" size={14} />
          </button>
        </li>
      ))}
      <li><button type="button" onClick={p.onClear} className="min-h-9 px-2 text-xs font-semibold text-muted underline-offset-2 hover:underline">Limpar</button></li>
    </ul>
  )
}
