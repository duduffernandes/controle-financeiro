import { useMemo, useState, type ReactNode } from 'react'
import { Fit } from '../components/Fit'
import { Link, useSearchParams } from 'react-router'
import { navMemory } from '../lib/navMemory'
import { installmentInfos, installmentSummary, txMonthFor } from '../domain/installmentView'
import { CompraParcelada } from '../components/lanc/Parcela'
import { toTx, useAccounts, useBudgets, useBulkUpdate, useCards, useCategories, useTransactions, type TxRow } from '../data/finance'
import { useViewer } from '../data/viewer'
import { cutoffDate, type Entry } from '../domain/average'
import { budgetKeys, labelOf } from '../domain/categoryTree'
import { accountFlow, dayBalances, defaultDueMonth, dueMonthOfTx, inOrigin, invoiceView, type Origin } from '../domain/ledgerView'
import { incomeEffect, spendingEffect } from '../domain/rules'
import { matchesQuery } from '../domain/search'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { KIND_LABEL } from '../lib/labels'
import { monthLabel, monthOf, type YearMonth } from '../lib/months'
import { usePrefs } from '../lib/PrefsContext'
import { useMedia } from '../lib/useMedia'
import { Icon } from '../components/icons'
import { PageTop } from '../components/layout/PageTop'
import { SectionTabs, pickTab, type TabItem } from '../components/layout/SectionTabs'
import { Sheet } from '../components/layout/Sheet'
import { TwoCol } from '../components/layout/TwoCol'
import { usePeople } from '../data/people'
import { BarraSelecao } from '../components/lanc/BarraSelecao'
import { CategoriasDoMes } from '../components/lanc/CategoriasDoMes'
import { Busca, CamposFiltro, ChipsFiltro, NO_FILTERS, activeCount, type FiltroState, type FiltrosProps } from '../components/lanc/Filtros'
import { Lista, signedAmount } from '../components/lanc/Lista'
import { Recorrentes } from '../components/lanc/Recorrentes'
import { RevisarLote } from '../components/lanc/RevisarLote'
import type { SwipeAction } from '../components/lanc/SwipeRow'
import { Money } from '../components/Money'
import { MonthPicker } from '../components/MonthPicker'
import { useToast } from '../components/Toast'
import { Button, Esqueleto, Notice } from '../components/ui'
import { LancamentoForm } from './Lancamento'

type Aba = 'transacoes' | 'categorias' | 'revisar' | 'recorrentes'
const box = 'flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]'

/** Lançamentos: abas Transações / Categorias / A revisar (N) / Recorrentes (`?aba=`). */
export function Lancamentos() {
  const { meId, readable, nameOf, canEdit } = useViewer()
  const { prefs } = usePrefs()
  const bulk = useBulkUpdate()
  const toast = useToast()
  const wide = useMedia('(min-width: 1024px)')
  const [params, setParams] = useSearchParams()
  const [owner, setOwner] = useState<string | null>(null)
  const ownerId = owner ?? meId
  const today = todayInSaoPaulo()
  const month: YearMonth = params.get('mes') ?? monthOf(today)
  const categoryFilter = params.get('categoria')
  const cardFilter = params.get('cartao')

  const txs = useTransactions(ownerId)
  const accounts = useAccounts(ownerId)
  const cards = useCards(ownerId)
  const people = usePeople(ownerId)
  const peopleById = useMemo(() => new Map((people.data ?? []).map((x) => [x.id, x])), [people.data])
  const categories = useCategories()
  const budgets = useBudgets()
  const cats = useMemo(() => categories.data ?? [], [categories.data])
  const toReview = (txs.data ?? []).filter((t) => t.needs_review).length
  const TABS: TabItem<Aba>[] = [
    { id: 'transacoes', label: 'Transações' }, { id: 'categorias', label: 'Categorias' },
    { id: 'revisar', label: 'A revisar', badge: toReview }, { id: 'recorrentes', label: 'Recorrentes' },
  ]
  const tab: Aba = params.get('revisar') === '1' ? 'revisar' : pickTab(TABS, params.get('aba'), 'transacoes')
  const reviewOnly = tab === 'revisar'
  // "?lote=<id>" (fim da importação): A revisar só com o que essa importação trouxe
  const batchFilter = reviewOnly ? params.get('lote') : null
  const origin: Origin = reviewOnly ? 'all' : params.get('origem') === 'conta' ? 'account' : params.get('origem') === 'cartoes' ? 'cards' : 'all'

  // "?parcelados=1" (aviso de parcela que termina) já abre com o filtro ligado
  // Volta com os filtros de antes (memória do app aberto; some ao sair)
  const [f, setFState] = useState<FiltroState>(() => {
    // Quem chega por um atalho (categoria, cartão, lote da importação) vê o atalho sem filtros antigos por cima
    const fromLink = ['categoria', 'cartao', 'lote', 'parcelados'].some((k) => params.has(k))
    const kept = fromLink ? undefined : navMemory.get<FiltroState>('lanc-filtros')
    return params.get('parcelados') === '1' ? { ...(kept ?? NO_FILTERS), parcelados: true } : kept ?? NO_FILTERS
  })
  const setF: typeof setFState = (v) => setFState((old) => {
    const next = typeof v === 'function' ? v(old) : v
    navMemory.set('lanc-filtros', next)
    return next
  })
  const patchF = (p: Partial<FiltroState>) => setF((old) => ({ ...old, ...p }))
  const ranged = f.from !== '' || f.to !== ''
  /** Com busca: procurar em todos os meses (botão "Buscar em todos os meses") */
  const [allMonths, setAllMonths] = useState(false)
  const searchAll = allMonths && f.query.trim() !== ''
  const [oneByOne, setOneByOne] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [opened, setOpened] = useState<TxRow | null>(null)

  const accountTypes = useMemo(() => new Map((accounts.data ?? []).map((a) => [a.id, a.type])), [accounts.data])
  const cycles = useMemo(() => (cards.data ?? []).map((c) => ({ id: c.id, closingDay: c.closing_day, dueDay: c.due_day })), [cards.data])
  const cycleById = useMemo(() => new Map(cycles.map((c) => [c.id, c])), [cycles])
  /** Cartões: a fatura que vence neste mês */
  const dueMonth: YearMonth = params.get('fatura') ?? defaultDueMonth(cycles.filter((c) => cardFilter === null || c.id === cardFilter), today)
  const inPeriod = (t: TxRow) => {
    if (origin !== 'cards') return monthOf(t.date) === month
    const card = t.card_id ? cycleById.get(t.card_id) : undefined
    return card !== undefined && dueMonthOfTx({ date: t.date, invoiceDue: t.invoice_due, kind: t.kind }, card) === dueMonth
  }
  const cardName = (id: string | null) => cards.data?.find((c) => c.id === id)?.nickname ?? 'Cartão'
  const accountName = (id: string | null) => accounts.data?.find((a) => a.id === id)?.nickname ?? 'Conta'
  const sourceName = (t: TxRow) => (t.card_id ? cardName(t.card_id) : accountName(t.account_id))
  const sourceLabel = (t: TxRow) => (t.kind === 'card_payment' && t.card_id && t.account_id ? `${accountName(t.account_id)} → ${cardName(t.card_id)}` : sourceName(t))
  const catName = (id: string | null) => labelOf(cats, id)
  const inOriginRow = (t: TxRow) => inOrigin({ accountId: t.account_id, cardId: t.card_id, kind: t.kind }, origin, accountTypes)
    && !(origin === 'cards' && cardFilter && t.card_id !== cardFilter)

  // Parcelas da mesma compra juntas (mês da fatura, no cartão): faltam, termina e total
  const installments = useMemo(() => installmentInfos((txs.data ?? []).map(toTx), txMonthFor(cycles)), [txs.data, cycles])

  const { filtered, otherMonths } = useMemo(() => {
    const passes = (t: TxRow, anyMonth: boolean) => {
      if (reviewOnly) {
        if (!t.needs_review) return false
        if (batchFilter && t.import_batch_id !== batchFilter) return false
      } else if (ranged) {
        if ((f.from && t.date < f.from) || (f.to && t.date > f.to)) return false
      } else if (!anyMonth && !inPeriod(t)) return false
      if (!inOriginRow(t)) return false
      // Grupo no filtro = o grupo e as subcategorias dele
      if (categoryFilter && !budgetKeys(cats, t.category_id).includes(categoryFilter)) return false
      const categorized = t.kind === 'expense' || t.kind === 'refund' || t.kind === 'income'
      if (f.uncat && !(categorized && t.category_id === null)) return false
      if (f.parcelados && !installments.has(t.id)) return false
      if (f.person === 'others' && !t.person_id) return false
      if (f.person !== 'all' && f.person !== 'others' && t.person_id !== f.person) return false
      if (f.scope !== 'all' && t.scope !== f.scope) return false
      if (f.kind === 'spending' && t.kind !== 'expense' && t.kind !== 'refund') return false
      if (f.kind === 'income' && t.kind !== 'income') return false
      if (f.kind === 'other' && !['transfer', 'card_payment', 'settlement'].includes(t.kind)) return false
      return matchesQuery({
        description: t.description, detail: t.notes, amountCents: t.amount_cents,
        categoryLabel: categorized ? labelOf(cats, t.category_id) : null, uncategorized: categorized && t.category_id === null,
        sourceName: sourceName(t), kindLabel: KIND_LABEL[t.kind], household: t.scope === 'household',
      }, f.query)
    }
    const rows = txs.data ?? []
    const list = rows.filter((t) => passes(t, searchAll))
    const others = f.query.trim() !== '' && !searchAll && !ranged && !reviewOnly ? rows.filter((t) => !inPeriod(t) && passes(t, true)).length : 0
    return { filtered: list, otherMonths: others }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txs.data, month, categoryFilter, f, reviewOnly, cats, ranged, searchAll, accounts.data, cards.data, origin, cardFilter, dueMonth, accountTypes, cycleById, installments])

  const totals = useMemo(() => {
    // Conta corrente: o dinheiro que de fato entrou e saiu (inclui o pagamento da fatura)
    if (origin === 'account') return accountFlow(filtered.map(toTx), accountTypes)
    let spending = 0
    let income = 0
    for (const r of filtered) {
      const t = toTx(r)
      // Saídas da lista = valor cheio (o que saiu), mesmo com parte de outra pessoa ("A receber")
      spending += spendingEffect({ ...t, personId: null })
      income += incomeEffect(t)
    }
    return { spending, income }
  }, [filtered, origin, accountTypes])
  const invoice = useMemo(() => origin === 'cards' ? invoiceView((txs.data ?? []).map(toTx), cycles, dueMonth, cardFilter, today) : null,
    [origin, txs.data, cycles, dueMonth, cardFilter, today])

  // Aba Categorias: gastos da lista (origem e Pessoal/Casa), todos os meses, para comparar com a média
  const catData = useMemo(() => {
    const entries: Entry[] = []
    const own = new Map<string | null, number>()
    const count = new Map<string | null, number>()
    const dataMonths = new Set<YearMonth>()
    for (const r of txs.data ?? []) {
      // Cartões: cada compra conta no mês em que a FATURA vence (a soma bate com o total da fatura)
      const card = origin === 'cards' && r.card_id ? cycleById.get(r.card_id) : undefined
      const due = card ? dueMonthOfTx({ date: r.date, invoiceDue: r.invoice_due, kind: r.kind }, card) : null
      if (origin !== 'cards') dataMonths.add(monthOf(r.date))
      if (!inOriginRow(r)) continue
      if (due) dataMonths.add(due)
      const v = spendingEffect(toTx(r))
      if (v === 0) continue
      if (inPeriod(r) && r.scope === 'personal') own.set(r.category_id, (own.get(r.category_id) ?? 0) + v)
      if (f.scope !== 'all' && r.scope !== f.scope) continue
      if (inPeriod(r)) count.set(r.category_id, (count.get(r.category_id) ?? 0) + 1)
      if (origin === 'cards' && !due) continue
      entries.push({ date: due ? `${due}-01` : r.date, cents: v, categoryId: r.category_id, outsideAverage: r.outside_average, paidBy: null })
    }
    return { entries, own, count, dataMonths }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txs.data, month, f.scope, origin, cardFilter, dueMonth, accountTypes, cycleById])
  const myBudgets = (budgets.data ?? []).filter((b) => b.scope === 'personal' && b.owner_id === ownerId)

  const byDate = useMemo(() => {
    const groups = new Map<string, TxRow[]>()
    for (const t of filtered) groups.set(t.date, [...(groups.get(t.date) ?? []), t])
    return [...groups.entries()]
  }, [filtered])
  // Conta corrente: saldo no fim de cada dia, como no extrato (com todos os lançamentos, não só os filtrados)
  const balances = useMemo(() => {
    if (origin !== 'account') return new Map<string, number>()
    const checking = (accounts.data ?? []).filter((a) => a.type === 'checking' && !a.archived)
      .map((a) => ({ id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }))
    return dayBalances(checking, (txs.data ?? []).map(toTx), byDate.map(([d]) => d))
  }, [origin, accounts.data, txs.data, byDate])

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }
  const setTab = (t: Aba) => {
    setSelecting(false)
    setSelected(new Set())
    set({ aba: t === 'transacoes' ? null : t, revisar: null })
  }
  const setOrigin = (o: Origin) => set({ origem: o === 'account' ? 'conta' : o === 'cards' ? 'cartoes' : null, cartao: null, fatura: null })
  const groupLink = (g: string | null) => {
    const next = new URLSearchParams(params)
    next.delete('aba')
    if (g) next.set('categoria', g)
    next.set('mes', month)
    return `/lancamentos?${next.toString()}`
  }
  const clearFilters = () => {
    setF(NO_FILTERS)
    setAllMonths(false)
    set({ origem: null, cartao: null, fatura: null, categoria: null })
  }

  const viewingOther = ownerId !== meId
  const editable = ownerId !== null && canEdit(ownerId)
  const toggle = (id: string, on: boolean) => setSelected((old) => {
    const n = new Set(old)
    if (on) n.add(id)
    else n.delete(id)
    return n
  })
  const endSelect = () => { setSelecting(false); setSelected(new Set()) }
  const selectedRows = (txs.data ?? []).filter((t) => selected.has(t.id))
  const spendingRows = selectedRows.filter((t) => t.kind === 'expense' || t.kind === 'refund')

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
  /** Deslizar um lançamento (toque): Casa/Pessoal e "Já revisei". Também na seleção. */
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

  const filtros: FiltrosProps = {
    value: f, onChange: patchF, origin, setOrigin, cards: cards.data ?? [], cardFilter, setCard: (id) => set({ cartao: id, fatura: null }),
    categoryFilter, setCategory: (id) => set({ categoria: id }), categories: cats, onClear: clearFilters,
    people: people.data ?? [],
  }
  const nFilters = activeCount(f, origin, cardFilter, categoryFilter)
  const monthName = monthLabel(month).toLowerCase()

  // ——— Peças ———
  const resumo = (
    <section aria-labelledby="resumo-lanc" className={box}>
      <h2 id="resumo-lanc" className="flex items-center gap-2 text-base font-bold">
        <Icon name="chart" size={18} className="text-muted" />{invoice ? `Resumo da fatura de ${monthLabel(dueMonth).toLowerCase()}` : `Resumo de ${monthName}`}
      </h2>
      {invoice ? (
        <dl className="grid grid-cols-2 gap-2">
          <Tile label="Compras" tone="bad"><Money cents={invoice.purchases} /></Tile>
          <Tile label="Estornos e créditos" tone="ok"><Money cents={invoice.credits} /></Tile>
          <Tile label="Total da fatura"><Money cents={invoice.total} /></Tile>
          <Tile label={invoice.paid >= invoice.total && invoice.total > 0 ? 'Paga' : 'Pago até agora'}><Money cents={Math.min(invoice.paid, Math.max(invoice.total, 0))} /></Tile>
        </dl>
      ) : (
        <dl className="grid grid-cols-2 gap-2">
          <Tile label="Entradas" tone="ok" icon="down"><Money cents={totals.income} /></Tile>
          <Tile label="Saídas" tone="bad" icon="up"><Money cents={totals.spending} /></Tile>
          {wide ? (
            <>
              <Tile label="Lançamentos">{filtered.length}</Tile>
              <Tile label="A revisar" tone="warn">{filtered.filter((t) => t.needs_review).length}</Tile>
            </>
          ) : null}
        </dl>
      )}
      {f.parcelados && (() => {
        const sum = installmentSummary(filtered.flatMap((t) => { const i = installments.get(t.id); return i ? [i] : [] }))
        return (
          <dl className="grid grid-cols-1 gap-2">
            <Tile label="Ainda falta pagar" tone="warn"><Money cents={sum.remainingCents} /></Tile>
            <Tile label="Parcelas neste período"><Money cents={sum.perMonthCents} /></Tile>
            <Tile label="Terminam aqui" tone="ok">{sum.endingCount} {sum.endingCount === 1 ? 'compra' : 'compras'}</Tile>
          </dl>
        )
      })()}
      {!invoice && (
        <p className="text-sm text-muted">
          Resultado <Money cents={totals.income - totals.spending} signed className={`font-bold ${totals.income - totals.spending < 0 ? 'text-bad' : 'text-ok'}`} />
          {wide && ' · o resumo segue os filtros escolhidos.'}
        </p>
      )}
    </section>
  )

  const avisos = (
    <>
      {otherMonths > 0 && (
        <button type="button" onClick={() => setAllMonths(true)} className="min-h-11 w-fit text-left text-sm font-semibold text-brand underline-offset-2 hover:underline">
          Buscar em todos os meses ({otherMonths} {otherMonths === 1 ? 'resultado' : 'resultados'} em outros meses)
        </button>
      )}
      {searchAll && !ranged && (
        <p className="flex flex-wrap items-center gap-2 text-sm">Mostrando a busca em todos os meses.
          <button type="button" onClick={() => setAllMonths(false)} className="min-h-11 font-semibold text-brand underline-offset-2 hover:underline">Só este mês</button>
        </p>
      )}
      {ranged && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Mostrando {f.from ? `de ${formatDateBR(f.from)}` : 'desde o início'} {f.to ? `até ${formatDateBR(f.to)}` : 'até hoje'}, em todos os meses.
          <button type="button" onClick={() => patchF({ from: '', to: '' })} className="min-h-11 font-semibold text-brand underline-offset-2 hover:underline">Limpar período</button>
        </p>
      )}
      {categoryFilter && wide && (
        <p className="text-sm">Filtrando por <strong>{catName(categoryFilter)}</strong>.{' '}
          <button type="button" className="min-h-11 font-semibold text-brand underline" onClick={() => set({ categoria: null })}>Limpar</button>
        </p>
      )}
      {origin === 'cards' && (cards.data ?? []).length === 0 && !cards.isPending && (
        <Notice tone="info">Nenhum cartão cadastrado. <Link to="/contas" className="underline">Cadastrar um cartão</Link></Notice>
      )}
    </>
  )

  const barra = (selecting || selected.size > 0) && editable && (
    <BarraSelecao count={selected.size} total={selectedRows.reduce((s, t) => s + (t.kind === 'transfer' ? 0 : signedAmount(t)), 0)} categories={cats}
      busy={bulk.isPending} wide={wide} onClose={endSelect}
      onCategory={(id) => {
        const cat = cats.find((c) => c.id === id)
        if (!cat) return
        const rows = selectedRows.filter((t) => (cat.kind === 'income' ? t.kind === 'income' : t.kind === 'expense' || t.kind === 'refund'))
        void applyBulk({ category_id: id, needs_review: false }, rows, `Categoria “${catName(cat.id)}” aplicada`)
      }}
      people={people.data ?? []}
      onPerson={(pid) => {
        const name = (people.data ?? []).find((x) => x.id === pid)?.name
        void applyBulk({ person_id: pid, person_cents: null }, spendingRows.filter((t) => t.scope === 'personal'), pid ? `Marcados como da ${name ?? 'pessoa'}` : 'Marcados como meus')
      }}
      onHouse={() => void applyBulk({ scope: 'household', person_id: null, person_cents: null }, spendingRows, 'Marcados como Casa')}
      onPersonal={() => void applyBulk({ scope: 'personal' }, spendingRows, 'Marcados como Pessoal')}
      onReviewed={() => void applyBulk({ needs_review: false }, selectedRows, 'Marcados como revisados')} />
  )

  const lista = txs.isPending ? <Esqueleto linhas={6} />
    : txs.isError ? <Notice tone="bad">Não foi possível carregar. <button className="underline" onClick={() => void txs.refetch()}>Tentar de novo</button></Notice>
      : byDate.length === 0 ? (
        <Notice tone="info">
          {reviewOnly ? 'Nada a revisar. Tudo tem categoria.' : origin === 'cards' ? 'Nenhum lançamento nesta fatura com esses filtros.' : 'Nenhum lançamento neste mês com esses filtros.'}{' '}
          {!viewingOther && !reviewOnly && <Link to="/novo" className="underline">Fazer um lançamento</Link>}
        </Notice>
      ) : (
        <Lista byDate={byDate} today={today} origin={origin} balances={balances} wide={wide} checkboxes={wide && editable}
          selecting={selecting || (wide && selected.size > 0)} selected={selected} toggle={toggle}
          startSelect={editable ? (id) => { setSelecting(true); setSelected(new Set([id])) } : null}
          onOpen={setOpened} swipeActions={swipeActions} catName={catName} sourceLabel={sourceLabel} installments={installments} people={peopleById} />
      )

  let body: ReactNode
  if (tab === 'transacoes') {
    body = wide ? (
      <TwoCol sideLabel="Filtros, resumo e ações" main={<>{barra}{avisos}{lista}</>} side={<>
        <section aria-labelledby="filtros-lanc" className={box}>
          <div className="flex items-center justify-between gap-2">
            <h2 id="filtros-lanc" className="flex items-center gap-2 text-base font-bold"><Icon name="sliders" size={18} className="text-muted" />Filtros</h2>
            {nFilters + (f.query ? 1 : 0) > 0 && <button type="button" onClick={clearFilters} className="min-h-11 text-sm font-semibold text-brand">Limpar</button>}
          </div>
          <Busca value={f.query} onChange={(q) => { patchF({ query: q }); if (q.trim() === '') setAllMonths(false) }} />
          <CamposFiltro {...filtros} />
        </section>
        {resumo}
        {editable && (
          <section aria-labelledby="acoes-lanc" className={box}>
            <h2 id="acoes-lanc" className="text-base font-bold">Ações</h2>
            {!viewingOther && <Link to="/novo" className="flex min-h-11 items-center justify-center rounded-full bg-brand px-4 font-semibold text-brand-ink">+ Novo lançamento</Link>}
            <Button type="button" variant="secondary" aria-pressed={selecting} onClick={() => (selecting ? endSelect() : setSelecting(true))}>
              {selecting ? 'Terminar seleção' : 'Selecionar vários'}
            </Button>
          </section>
        )}
      </>} />
    ) : (
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center gap-2">
          <Busca value={f.query} onChange={(q) => { patchF({ query: q }); if (q.trim() === '') setAllMonths(false) }} />
          <button type="button" onClick={() => setFiltersOpen(true)}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-card px-3 text-sm font-semibold shadow-sm">
            <Icon name="sliders" size={16} />Filtros{nFilters > 0 && <span className="num"> {nFilters}<span className="sr-only"> ligados</span></span>}
          </button>
        </div>
        <ChipsFiltro {...filtros} catName={(id) => catName(id)} />
        {editable && !selecting && (
          <button type="button" onClick={() => setSelecting(true)} className="-mt-1 min-h-11 w-fit text-sm font-semibold text-brand underline-offset-2 hover:underline">
            Selecionar vários
          </button>
        )}
        {resumo}
        {avisos}
        {lista}
        {byDate.length > 0 && editable && !selecting && (
          <p className="text-center text-xs text-muted">← deslize: Casa/Pessoal · Já revisei. Segure para selecionar vários.</p>
        )}
        {barra}
        <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filtros">
          <div className="flex flex-col gap-4">
            <CamposFiltro {...filtros} />
            <div className="flex gap-2">
              <Button type="button" className="flex-1" onClick={() => setFiltersOpen(false)}>Ver {filtered.length} {filtered.length === 1 ? 'lançamento' : 'lançamentos'}</Button>
              <Button type="button" variant="secondary" onClick={clearFilters}>Limpar</Button>
            </div>
          </div>
        </Sheet>
      </div>
    )
  } else if (tab === 'categorias') {
    body = txs.isPending || categories.isPending ? <Esqueleto linhas={4} /> : (
      <CategoriasDoMes entries={catData.entries} dataMonths={catData.dataMonths} month={origin === 'cards' ? dueMonth : month}
        today={origin === 'cards' ? cutoffDate(dueMonth, 31) : today}
        invoice={origin === 'cards' ? { label: monthLabel(dueMonth).toLowerCase(), open: dueMonth >= defaultDueMonth(cycles.filter((c) => cardFilter === null || c.id === cardFilter), today) } : null}
        window={prefs.averageWindow} me={ownerId ?? ''} categories={cats} budgets={myBudgets} personalByCat={catData.own} countByCat={catData.count} linkOf={groupLink} />
    )
  } else if (tab === 'revisar') {
    const lojas = new Set(filtered.map((t) => t.description.toLowerCase().split(' ').slice(0, 3).join(' '))).size
    body = (
      <TwoCol sideLabel="Resumo do que falta revisar" main={<>
        {batchFilter && (
          <p className="flex flex-wrap items-center gap-2 rounded-2xl bg-card2 px-4 py-2 text-sm">
            Mostrando só os da importação que você acabou de fazer.
            <button type="button" className="min-h-11 font-semibold text-brand underline underline-offset-2"
              onClick={() => setParams((p) => { p.delete('lote'); return p })}>Ver todos a revisar</button>
          </p>
        )}
        {txs.isPending ? <Esqueleto linhas={4} />
          : editable && !oneByOne && filtered.length > 0 && ownerId
            ? <RevisarLote rows={filtered} history={txs.data ?? []} categories={cats} ownerId={ownerId} own={!viewingOther} wide={wide} onOpen={setOpened} sourceLabel={sourceLabel} />
            : <>{barra}{lista}</>}
      </>} side={
        <section aria-labelledby="rev-resumo" className={box}>
          <h2 id="rev-resumo" className="flex items-center gap-2 text-base font-bold"><Icon name="risk" size={18} className="text-muted" />A revisar</h2>
          <dl className="grid grid-cols-2 gap-2">
            <Tile label="Lançamentos" tone="warn">{filtered.length}</Tile>
            <Tile label="Lojas">{lojas}</Tile>
          </dl>
          {editable && filtered.length > 0 && (
            <div role="radiogroup" aria-label="Como revisar" className="grid grid-cols-2 rounded-full bg-card2 p-1">
              {([[false, 'Agrupado por loja'], [true, 'Um a um']] as const).map(([v, label]) => (
                <button key={label} type="button" role="radio" aria-checked={oneByOne === v} onClick={() => { setOneByOne(v); endSelect() }}
                  className={`min-h-11 rounded-full px-2 text-sm font-semibold ${oneByOne === v ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted'}`}>{label}</button>
              ))}
            </div>
          )}
          <p className="text-xs text-muted">Lançamentos sem categoria não entram nos gráficos até serem revisados.</p>
        </section>
      } />
    )
  } else {
    body = txs.isPending ? <Esqueleto linhas={4} />
      : <Recorrentes txs={txs.data ?? []} categories={cats} cards={cards.data ?? []} accounts={accounts.data ?? []} own={!viewingOther && editable} today={today} />
  }

  const subtitle = tab === 'revisar' ? `${toReview} sem categoria`
    : tab === 'recorrentes' ? 'Compras que se repetem todo mês'
      : origin === 'cards' ? `Fatura que vence em ${monthLabel(dueMonth).toLowerCase()}`
        : `${filtered.length} ${filtered.length === 1 ? 'lançamento' : 'lançamentos'} em ${monthName}`
  const showMonth = tab === 'transacoes' || tab === 'categorias'
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageTop title="Lançamentos" subtitle={subtitle} controls={showMonth || !viewingOther ? <>
        {showMonth && (
          <div className="rounded-full bg-card shadow-sm md:bg-card2 md:shadow-none">
            {origin === 'cards'
              ? <MonthPicker value={dueMonth} onChange={(m) => set({ fatura: m })} prefix="Fatura que vence em" />
              : <MonthPicker value={month} onChange={(m) => set({ mes: m })} />}
          </div>
        )}
        {!viewingOther && (
          <Link to="/importar" className="hidden min-h-11 items-center gap-1.5 rounded-full bg-card2 px-4 text-sm font-semibold lg:inline-flex">
            <Icon name="upload" size={16} />Importar arquivo
          </Link>
        )}
      </> : undefined} />

      {readable.length > 0 && meId && (
        <div role="radiogroup" aria-label="De quem" className="inline-flex w-fit rounded-full bg-card p-1 shadow-[var(--shadow-soft)]">
          {[{ id: meId, name: 'Meus' }, ...readable.map((p) => ({ id: p.id, name: p.name }))].map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={ownerId === p.id} onClick={() => { setOwner(p.id === meId ? null : p.id); endSelect() }}
              className={`min-h-11 rounded-full px-4 text-sm font-semibold ${ownerId === p.id ? 'bg-brand text-brand-ink' : ''}`}>{p.name}</button>
          ))}
        </div>
      )}
      {viewingOther && ownerId && <Notice tone="info">Você está vendo os lançamentos pessoais de {nameOf(ownerId)}.</Notice>}

      <SectionTabs label="Seções dos lançamentos" tabs={TABS} value={tab} onChange={setTab} />
      {body}

      <Sheet open={opened !== null} onClose={() => setOpened(null)} title={opened?.description ?? 'Lançamento'} side="center">
        {opened && (
          <div className="flex flex-col gap-4">
            <p className="-mt-2 text-sm text-muted">{formatDateBR(opened.date)} · {sourceLabel(opened)}{opened.invoice_due ? ` · fatura que vence em ${formatDateBR(opened.invoice_due)}` : ''}</p>
            {(() => { const info = installments.get(opened.id); return info ? <CompraParcelada info={info} today={today} card={opened.card_id !== null} /> : null })()}
            <LancamentoForm key={opened.id} existing={opened} history={txs.data ?? []} onDone={() => setOpened(null)} />
          </div>
        )}
      </Sheet>
    </div>
  )
}

function Tile({ label, tone, icon, children }: { label: string; tone?: 'ok' | 'bad' | 'warn'; icon?: 'up' | 'down'; children: ReactNode }) {
  const bg = tone === 'ok' ? 'bg-ok-bg' : tone === 'bad' ? 'bg-bad-bg' : tone === 'warn' ? 'bg-warn-bg' : 'bg-card2'
  const fg = tone === 'ok' ? 'text-ok' : tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : ''
  return (
    <div className={`min-w-0 rounded-2xl px-3 py-2 ${bg}`}>
      <dt className={`flex items-center gap-1 text-xs font-semibold ${fg || 'text-muted'}`}>{icon && <Icon name={icon} size={12} />}{label}</dt>
      <dd className={`text-lg font-bold ${fg}`}><Fit>{children}</Fit></dd>
    </div>
  )
}
