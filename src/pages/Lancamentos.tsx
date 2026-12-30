import { useMemo, useState } from 'react'
import { CategoryOptions } from '../components/CategorySelect'
import { budgetKeys, labelOf } from '../domain/categoryTree'
import { CategoriasDoMes } from '../components/lanc/CategoriasDoMes'
import { Card } from '../components/ui'
import { Link, useSearchParams } from 'react-router'
import { toTx, useAccounts, useBudgets, useBulkUpdate, useCards, useCategories, useTransactions, type TxRow } from '../data/finance'
import { useViewer } from '../data/viewer'
import { incomeEffect, spendingEffect } from '../domain/rules'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { KIND_LABEL } from '../lib/labels'
import { monthOf, type YearMonth } from '../lib/months'
import { matchesQuery } from '../domain/search'
import { RevisarLote } from '../components/lanc/RevisarLote'
import { accountFlow, dayBalances, dayTotal, defaultDueMonth, dueMonthOfTx, inOrigin, invoiceView, type Origin } from '../domain/ledgerView'
import { Money } from '../components/Money'
import { MonthPicker } from '../components/MonthPicker'
import { Button, Notice } from '../components/ui'
import { useToast } from '../components/Toast'
import { CategoryIcon } from '../components/CategoryIcon'
import { Icon } from '../components/icons'
import { MaisOpcoes } from '../components/lanc/MaisOpcoes'
import { SwipeRow, type SwipeAction } from '../components/lanc/SwipeRow'

const MES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']
/** "HOJE, 22 DEZ", "ONTEM, 21 DEZ" ou "20 DEZ". */
function dayHeader(date: string, today: string): string {
  const base = `${Number(date.slice(8, 10))} ${MES[Number(date.slice(5, 7)) - 1] ?? ''}`
  const diff = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86_400_000)
  return diff === 0 ? `HOJE, ${base}` : diff === 1 ? `ONTEM, ${base}` : base
}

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
  const tab = params.get('aba') === 'categorias' && !reviewOnly ? 'categorias' : 'transacoes'
  const origin: Origin = reviewOnly ? 'all' : params.get('origem') === 'conta' ? 'account' : params.get('origem') === 'cartoes' ? 'cards' : 'all'
  const cardFilter = params.get('cartao')
  const [query, setQuery] = useState('')
  /** Período "De/Até": quando preenchido, substitui o mês e busca em todos os meses */
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const ranged = from !== '' || to !== ''
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const activeFilters = [from !== '' || to !== '', kindFilter !== 'all', scopeFilter !== 'all'].filter(Boolean).length

  const txs = useTransactions(ownerId)
  const accounts = useAccounts(ownerId)
  const cards = useCards(ownerId)
  const categories = useCategories()
  const budgets = useBudgets()
  const accountTypes = useMemo(() => new Map((accounts.data ?? []).map((a) => [a.id, a.type])), [accounts.data])
  const cycles = useMemo(() => (cards.data ?? []).map((c) => ({ id: c.id, closingDay: c.closing_day, dueDay: c.due_day })), [cards.data])
  const cycleById = useMemo(() => new Map(cycles.map((c) => [c.id, c])), [cycles])
  /** Cartões: a fatura que vence neste mês */
  const dueMonth: YearMonth = params.get('fatura') ?? defaultDueMonth(cycles.filter((c) => cardFilter === null || c.id === cardFilter), todayInSaoPaulo())
  /** O lançamento está no período mostrado: no mês ou, em Cartões, na fatura escolhida */
  const inPeriod = (t: TxRow) => {
    if (origin !== 'cards') return monthOf(t.date) === month
    const card = t.card_id ? cycleById.get(t.card_id) : undefined
    return card !== undefined && dueMonthOfTx({ date: t.date, invoiceDue: t.invoice_due, kind: t.kind }, card) === dueMonth
  }

  const sourceName = (t: TxRow) => {
    if (t.card_id) return cards.data?.find((c) => c.id === t.card_id)?.nickname ?? 'Cartão'
    return accounts.data?.find((a) => a.id === t.account_id)?.nickname ?? 'Conta'
  }
  const catName = (id: string | null) => labelOf(categories.data ?? [], id)

  /** Com busca: procurar em todos os meses (o botão "Buscar em todos os meses") */
  const [allMonths, setAllMonths] = useState(false)
  /** "A revisar": agrupado por estabelecimento (padrão) ou um a um */
  const [oneByOne, setOneByOne] = useState(false)
  const searchAll = allMonths && query.trim() !== ''

  const { filtered, otherMonths } = useMemo(() => {
    const cats = categories.data ?? []
    const passes = (t: TxRow, anyMonth: boolean) => {
      if (reviewOnly) {
        if (!t.needs_review) return false
      } else if (ranged) {
        if ((from && t.date < from) || (to && t.date > to)) return false
      } else if (!anyMonth && !inPeriod(t)) return false
      if (!inOrigin({ accountId: t.account_id, cardId: t.card_id, kind: t.kind }, origin, accountTypes)) return false
      if (origin === 'cards' && cardFilter && t.card_id !== cardFilter) return false
      // Grupo no filtro = o grupo e as subcategorias dele
      if (categoryFilter && !budgetKeys(cats, t.category_id).includes(categoryFilter)) return false
      if (scopeFilter !== 'all' && t.scope !== scopeFilter) return false
      if (kindFilter === 'spending' && t.kind !== 'expense' && t.kind !== 'refund') return false
      if (kindFilter === 'income' && t.kind !== 'income') return false
      if (kindFilter === 'other' && !['transfer', 'card_payment', 'settlement'].includes(t.kind)) return false
      const categorized = t.kind === 'expense' || t.kind === 'refund' || t.kind === 'income'
      return matchesQuery({
        description: t.description, detail: t.notes, amountCents: t.amount_cents,
        categoryLabel: categorized ? labelOf(cats, t.category_id) : null,
        uncategorized: categorized && t.category_id === null,
        sourceName: sourceName(t), kindLabel: KIND_LABEL[t.kind], household: t.scope === 'household',
      }, query)
    }
    const rows = txs.data ?? []
    const list = rows.filter((t) => passes(t, searchAll))
    // Busca no mês: quantos resultados há nos outros meses
    const others = query.trim() !== '' && !searchAll && !ranged && !reviewOnly
      ? rows.filter((t) => !inPeriod(t) && passes(t, true)).length : 0
    return { filtered: list, otherMonths: others }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txs.data, month, categoryFilter, scopeFilter, kindFilter, query, reviewOnly, categories.data, ranged, from, to, searchAll, accounts.data, cards.data, origin, cardFilter, dueMonth, accountTypes, cycleById])

  const totals = useMemo(() => {
    // Conta corrente: o dinheiro que de fato entrou e saiu (inclui o pagamento da fatura)
    if (origin === 'account') return accountFlow(filtered.map(toTx), accountTypes)
    let spending = 0
    let income = 0
    for (const r of filtered) {
      const t = toTx(r)
      spending += spendingEffect(t)
      income += incomeEffect(t)
    }
    return { spending, income }
  }, [filtered, origin, accountTypes])

  // Aba Categorias: gasto do mês por categoria (respeita só o filtro Pessoal/Casa)
  const { spentByCat, personalByCat } = useMemo(() => {
    const m = new Map<string | null, number>()
    const own = new Map<string | null, number>() // só os pessoais: é o que o orçamento pessoal compara
    for (const r of txs.data ?? []) {
      if (!inPeriod(r)) continue
      if (!inOrigin({ accountId: r.account_id, cardId: r.card_id, kind: r.kind }, origin, accountTypes)) continue
      if (origin === 'cards' && cardFilter && r.card_id !== cardFilter) continue
      const v = spendingEffect(toTx(r))
      if (v === 0) continue
      if (r.scope === 'personal') own.set(r.category_id, (own.get(r.category_id) ?? 0) + v)
      if (scopeFilter !== 'all' && r.scope !== scopeFilter) continue
      m.set(r.category_id, (m.get(r.category_id) ?? 0) + v)
    }
    return { spentByCat: m, personalByCat: own }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txs.data, month, scopeFilter, origin, cardFilter, dueMonth, accountTypes, cycleById])
  // Cartões: totais da fatura escolhida (iguais aos do Início)
  const invoice = useMemo(() => origin === 'cards' ? invoiceView((txs.data ?? []).map(toTx), cycles, dueMonth, cardFilter, todayInSaoPaulo()) : null,
    [origin, txs.data, cycles, dueMonth, cardFilter])
  const myBudgets = (budgets.data ?? []).filter((b) => b.scope === 'personal' && b.owner_id === ownerId)

  const byDate = useMemo(() => {
    const groups = new Map<string, TxRow[]>()
    for (const t of filtered) groups.set(t.date, [...(groups.get(t.date) ?? []), t])
    return [...groups.entries()]
  }, [filtered])

  // Conta corrente: saldo no fim de cada dia, como no extrato do banco (com todos os lançamentos, não só os filtrados)
  const balances = useMemo(() => {
    if (origin !== 'account') return new Map<string, number>()
    const checking = (accounts.data ?? []).filter((a) => a.type === 'checking' && !a.archived)
      .map((a) => ({ id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }))
    return dayBalances(checking, (txs.data ?? []).map(toTx), byDate.map(([d]) => d))
  }, [origin, accounts.data, txs.data, byDate])

  const setTab = (t: 'categorias' | 'transacoes') => {
    const next = new URLSearchParams(params)
    if (t === 'categorias') next.set('aba', 'categorias')
    else next.delete('aba')
    setParams(next, { replace: true })
  }
  const groupLink = (g: string) => {
    const next = new URLSearchParams(params)
    next.delete('aba')
    next.set('categoria', g)
    next.set('mes', month)
    return `/lancamentos?${next.toString()}`
  }

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params)
    if (v === null) next.delete(k)
    else next.set(k, v)
    setParams(next, { replace: true })
  }
  const setMonth = (m: YearMonth) => {
    const next = new URLSearchParams(params)
    next.set('mes', m)
    setParams(next, { replace: true })
  }

  const today = todayInSaoPaulo()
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
  /** Ações ao deslizar um lançamento (toque): Casa/Pessoal e "Já revisei". Também em "Selecionar vários". */
  const swipeActions = (t: TxRow): SwipeAction[] => {
    if (!editable || selecting) return []
    const out: SwipeAction[] = []
    if (t.kind === 'expense' || t.kind === 'refund') {
      const toHouse = t.scope !== 'household'
      out.push({ label: toHouse ? 'Casa' : 'Pessoal', srLabel: `: marcar ${t.description} como ${toHouse ? 'Casa' : 'Pessoal'}`,
        onClick: () => void applyBulk({ scope: toHouse ? 'household' : 'personal' }, [t], toHouse ? 'Marcado como Casa' : 'Marcado como Pessoal') })
    }
    if (t.needs_review) out.push({ label: 'Já revisei', srLabel: `: ${t.description}`, tone: 'ok', onClick: () => void applyBulk({ needs_review: false }, [t], 'Marcado como revisado') })
    return out
  }
  const spendingRows = selectedRows.filter((t) => t.kind === 'expense' || t.kind === 'refund')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight">Lançamentos</h1>
        {!reviewOnly && (
          <div role="radiogroup" aria-label="Ver lançamentos como" className="inline-flex rounded-full bg-card p-1 shadow-sm">
            {([['transacoes', 'Transações', 'list'], ['categorias', 'Categorias', 'pie']] as const).map(([k, label, icon]) => (
              <button key={k} type="button" role="radio" aria-checked={tab === k} onClick={() => setTab(k)} title={label}
                className={`flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold ${tab === k ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted'}`}>
                <Icon name={icon} size={20} /><span className="sr-only md:not-sr-only">{label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {toReview > 0 && !reviewOnly && (
        <button type="button" onClick={() => setReview(true)}
          className="flex min-h-12 w-full items-center gap-2 rounded-2xl bg-warn-bg px-4 py-2 text-left text-sm text-ink">
          <Icon name="risk" size={18} className="shrink-0 text-warn" />
          <span className="grow"><strong>{toReview} {toReview === 1 ? 'lançamento' : 'lançamentos'} a revisar</strong> (sem categoria)</span>
          <span className="shrink-0 font-semibold text-brand">Revisar ›</span>
        </button>
      )}
      {reviewOnly && (
        <Button variant="secondary" className="w-fit" onClick={() => setReview(false)}>‹ Voltar ao mês</Button>
      )}

      {/* Filtros fixos no topo ao rolar a lista */}
      {!reviewOnly && (
        <div className="sticky top-0 z-20 -mx-4 flex flex-col gap-2 bg-paper/95 px-4 py-2 backdrop-blur md:-mx-8 md:px-8">
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-full bg-card shadow-sm">
              {origin === 'cards'
                ? <MonthPicker value={dueMonth} onChange={(m) => setParam('fatura', m)} prefix="Fatura que vence em" />
                : <MonthPicker value={month} onChange={setMonth} />}
            </div>
            {/* Celular: mês e "…" na mesma linha; a busca ocupa a linha de baixo */}
            <div className="contents sm:flex sm:min-w-[12rem] sm:flex-1 sm:items-center sm:gap-2">
              {tab === 'transacoes' ? (
                <label className="relative order-last flex w-full min-w-0 items-center sm:order-none sm:w-auto sm:grow">
                  <span className="sr-only">Buscar</span>
                  <Icon name="search" size={18} className="pointer-events-none absolute left-3 text-muted" />
                  <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); if (e.target.value.trim() === '') setAllMonths(false) }}
                    placeholder="Buscar descrição, categoria, valor"
                    className="min-h-11 w-full rounded-full border border-line bg-card pl-9 pr-3 text-base" />
                </label>
              ) : null}
              <div className="ml-auto sm:ml-0"><MaisOpcoes filtros={tab === 'transacoes' ? { open: filtersOpen, count: activeFilters, toggle: () => setFiltersOpen((v) => !v) } : null}
                importar={!viewingOther}
                selecionar={editable ? { on: selecting, toggle: () => { setSelecting(!selecting); setSelected(new Set()) } } : null} /></div>
            </div>
          </div>
          <div role="radiogroup" aria-label="Origem" className="grid grid-cols-3 rounded-full bg-card p-1 shadow-sm sm:max-w-md">
            {([['all', 'Tudo', null], ['account', 'Conta corrente', 'conta'], ['cards', 'Cartões', 'cartoes']] as const).map(([k, label, v]) => (
              <button key={k} type="button" role="radio" aria-checked={origin === k}
                onClick={() => { const n = new URLSearchParams(params); if (v) n.set('origem', v); else n.delete('origem'); n.delete('cartao'); n.delete('fatura'); setParams(n, { replace: true }) }}
                className={`min-h-11 rounded-full px-2 text-sm font-semibold ${origin === k ? 'bg-brand text-brand-ink shadow-sm' : ''}`}>{label}</button>
            ))}
          </div>
          {selecting && (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold">Selecionando: toque nos lançamentos.</span>
              <button type="button" onClick={() => { setSelecting(false); setSelected(new Set()) }}
                className="min-h-11 font-semibold text-brand underline-offset-2 hover:underline">Terminar seleção</button>
            </p>
          )}
        </div>
      )}
      {reviewOnly && editable && oneByOne && (
        <Button variant="secondary" className="w-fit" aria-pressed={selecting} onClick={() => { setSelecting(!selecting); setSelected(new Set()) }}>
          {selecting ? 'Terminar seleção' : 'Selecionar vários'}
        </Button>
      )}
      {reviewOnly && <Notice tone="info">Lançamentos importados sem categoria. Escolha a categoria (por grupo, um a um ou selecionando vários) e eles saem desta lista.</Notice>}
      {reviewOnly && editable && filtered.length > 0 && (
        <div role="radiogroup" aria-label="Como revisar" className="inline-flex w-fit rounded-3xl bg-card p-1 shadow-[var(--shadow-soft)]">
          {([[false, 'Agrupados'], [true, 'Ver um a um']] as const).map(([v, label]) => (
            <button key={label} type="button" role="radio" aria-checked={oneByOne === v} onClick={() => { setOneByOne(v); setSelecting(false); setSelected(new Set()) }}
              className={`min-h-11 rounded-full px-4 text-sm font-semibold ${oneByOne === v ? 'bg-brand text-brand-ink' : ''}`}>{label}</button>
          ))}
        </div>
      )}

      {readable.length > 0 && meId && (
        <div role="radiogroup" aria-label="De quem" className="inline-flex w-fit rounded-3xl bg-card shadow-[var(--shadow-soft)] p-1">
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

      {origin === 'cards' && (cards.data ?? []).length > 1 && (
        <div role="radiogroup" aria-label="Cartão" className="flex flex-wrap gap-2">
          {[{ id: null as string | null, nickname: 'Todos' }, ...(cards.data ?? []).filter((c) => !c.archived)].map((c) => (
            <button key={c.id ?? 'todos'} type="button" role="radio" aria-checked={cardFilter === c.id}
              onClick={() => { const n = new URLSearchParams(params); if (c.id) n.set('cartao', c.id); else n.delete('cartao'); n.delete('fatura'); setParams(n, { replace: true }) }}
              className={`min-h-11 rounded-full border px-4 text-sm font-medium ${cardFilter === c.id ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card'}`}>{c.nickname}</button>
          ))}
        </div>
      )}
      {origin === 'cards' && (cards.data ?? []).length === 0 && !cards.isPending && (
        <Notice tone="info">Nenhum cartão cadastrado. <Link to="/contas" className="underline">Cadastrar um cartão</Link></Notice>
      )}

      <Card aria-labelledby="resumo-lanc">
        <h2 id="resumo-lanc" className="sr-only">{invoice ? 'Resumo da fatura' : 'Resumo do mês'}</h2>
        {invoice ? (
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="flex flex-col items-center gap-1">
              <dt className="text-sm font-semibold text-muted">Compras</dt>
              <dd className="font-bold"><Money cents={invoice.purchases} /></dd>
            </div>
            <div className="flex flex-col items-center gap-1">
              <dt className="text-sm font-semibold text-muted">Estornos e créditos</dt>
              <dd className="font-bold text-ok"><Money cents={invoice.credits} /></dd>
            </div>
            <div className="flex flex-col items-center gap-1">
              <dt className="text-sm font-semibold text-muted">Total da fatura</dt>
              <dd className="font-bold"><Money cents={invoice.total} /></dd>
            </div>
            <div className="col-span-3 text-sm text-muted">
              <dt className="inline">{invoice.paid >= invoice.total && invoice.total > 0 ? 'Paga' : 'Pago até agora'}: </dt>
              <dd className="inline font-semibold text-ink"><Money cents={Math.min(invoice.paid, Math.max(invoice.total, 0))} /></dd>
            </div>
          </dl>
        ) : (
        <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="flex flex-col items-center gap-1">
              <dt className="flex items-center gap-1 text-sm font-semibold text-muted"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-ok-bg text-ok" aria-hidden="true"><Icon name="up" size={14} /></span>Entradas</dt>
              <dd className="font-bold text-ok"><Money cents={totals.income} /></dd>
            </div>
            <div className="flex flex-col items-center gap-1">
              <dt className="flex items-center gap-1 text-sm font-semibold text-muted"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-bad-bg text-bad" aria-hidden="true"><Icon name="down" size={14} /></span>Saídas</dt>
              <dd className="font-bold text-bad"><Money cents={totals.spending} /></dd>
            </div>
            <div className="flex flex-col items-center gap-1">
              <dt className="text-sm font-semibold text-muted">Resultado</dt>
              <dd className={`font-bold ${totals.income - totals.spending < 0 ? 'text-bad' : ''}`}><Money cents={totals.income - totals.spending} /></dd>
            </div>
          </dl>
        )}
      </Card>

      {tab === 'transacoes' && filtersOpen && <div className="flex flex-col gap-3">
        <div id="filtros-lanc" className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] sm:flex-row sm:flex-wrap sm:items-end">
        <div className="flex gap-3">
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-sm font-medium">De</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3 text-base" />
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-sm font-medium">Até</span>
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3 text-base" />
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Tipo</span>
          <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as KindFilter)}
            className="min-h-11 rounded-xl border border-line bg-card px-3">
            <option value="all">Todos</option>
            <option value="spending">Gastos e estornos</option>
            <option value="income">Receitas</option>
            <option value="other">Transferências, faturas e acertos</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Pessoal ou Casa</span>
          <select value={scopeFilter} onChange={(e) => setScopeFilter(e.target.value as ScopeFilter)}
            className="min-h-11 rounded-xl border border-line bg-card px-3">
            <option value="all">Todos</option>
            <option value="personal">Pessoal</option>
            <option value="household">Casa</option>
          </select>
        </label>
        </div>
      </div>}
      {tab === 'transacoes' && otherMonths > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" onClick={() => setAllMonths(true)} className="min-h-11 font-semibold text-brand underline-offset-2 hover:underline">
            Buscar em todos os meses ({otherMonths} {otherMonths === 1 ? 'resultado' : 'resultados'} em outros meses)
          </button>
        </p>
      )}
      {tab === 'transacoes' && searchAll && !ranged && !reviewOnly && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Mostrando a busca em todos os meses.
          <button type="button" onClick={() => setAllMonths(false)} className="min-h-11 font-semibold text-brand underline-offset-2 hover:underline">Só este mês</button>
        </p>
      )}
      {tab === 'transacoes' && ranged && !reviewOnly && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Mostrando {from ? `de ${formatDateBR(from)}` : 'desde o início'} {to ? `até ${formatDateBR(to)}` : 'até hoje'}, em todos os meses.
          <button type="button" onClick={() => { setFrom(''); setTo('') }} className="min-h-11 font-semibold text-brand underline-offset-2 hover:underline">Limpar período</button>
        </p>
      )}
      {categoryFilter && (
        <p className="text-sm">
          Filtrando por <strong>{catName(categoryFilter)}</strong>.{' '}
          <button className="underline" onClick={() => { const n = new URLSearchParams(params); n.delete('categoria'); setParams(n) }}>
            Limpar
          </button>
        </p>
      )}

      {reviewOnly && editable && !oneByOne && filtered.length > 0 && ownerId ? (
        <RevisarLote rows={filtered} history={txs.data ?? []} categories={categories.data ?? []} ownerId={ownerId} own={!viewingOther} />
      ) : tab === 'categorias' ? (
        txs.isPending ? <p aria-live="polite">Carregando…</p>
          : <CategoriasDoMes spentByCat={spentByCat} personalByCat={personalByCat} categories={categories.data ?? []} budgets={myBudgets} linkOf={groupLink} />
      ) : txs.isPending ? (
        <p aria-live="polite">Carregando…</p>
      ) : txs.isError ? (
        <Notice tone="bad">Não foi possível carregar. <button className="underline" onClick={() => void txs.refetch()}>Tentar de novo</button></Notice>
      ) : byDate.length === 0 ? (
        <Notice tone="info">
          {origin === 'cards' ? 'Nenhum lançamento nesta fatura com esses filtros.' : 'Nenhum lançamento neste mês com esses filtros.'}{' '}
          {!viewingOther && <Link to="/novo" className="underline">Fazer um lançamento</Link>}
        </Notice>
      ) : (
        <ol className="flex flex-col gap-4">
          {byDate.map(([date, items]) => (
            <li key={date}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2 px-1">
                <h2 className="text-xs font-bold tracking-wide text-muted">{dayHeader(date, today)}</h2>
                <span className="flex items-baseline gap-2 text-xs font-semibold text-muted">
                  <span><span className="sr-only">Total do dia: </span><Money cents={dayTotal(items.map(toTx), origin)} signed /></span>
                  {balances.has(date) && (
                    <>
                      <span aria-hidden="true">|</span>
                      <span className="font-medium">saldo <Money cents={balances.get(date) ?? 0} className="font-semibold" /></span>
                    </>
                  )}
                </span>
              </div>
              <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
                {items.map((t) => (
                  <SwipeRow key={t.id} actions={swipeActions(t)}>
                    {selecting && (
                      <input type="checkbox" className="ml-4 size-5 shrink-0" aria-label={`Selecionar ${t.description}${t.notes ? ` — ${t.notes}` : ''}`}
                        checked={selected.has(t.id)} onChange={(e) => toggle(t.id, e.target.checked)} />
                    )}
                    <Link to={`/lancamentos/${t.id}`} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-2 hover:bg-card2"
                      onClick={(e) => { if (selecting) { e.preventDefault(); toggle(t.id, !selected.has(t.id)) } }}>
                      <CategoryIcon categoryId={t.kind === 'expense' || t.kind === 'refund' || t.kind === 'income' ? t.category_id : null} size={40} />
                      <span className="min-w-0 grow">
                        <span className={`font-medium ${t.notes ? 'line-clamp-3 break-words' : 'block truncate'}`}>{t.description}{t.notes && <span className="font-semibold text-brand"> — {t.notes}</span>}</span>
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
                          <span className="rounded-full bg-card2 px-2 text-xs font-semibold text-ink">Casa</span>
                        )}
                      </span>
                    </Link>
                  </SwipeRow>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {selecting && selected.size > 0 && (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-2 text-sm shadow md:bottom-2">
          <span className="font-medium">{selected.size} selecionado(s):</span>
          <select className="min-h-11 rounded-xl border border-line bg-card px-3" aria-label="Mudar categoria dos selecionados" defaultValue=""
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
