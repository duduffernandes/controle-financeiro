import { useEffect, useMemo, useRef, useState } from 'react'
import { displayName } from '../../domain/cleanName'
import { CategoryOptions } from '../CategorySelect'
import { CategoryDot } from '../CategoryIcon'
import { Money } from '../Money'
import { Button, Notice } from '../ui'
import { useToast } from '../Toast'
import { toTx, useAccounts, useBulkUpdate, useCards, useCategoryRules, useDeleteRuleByPattern, useReclassify, useSaveCategory, useSaveRule, type Category, type TxRow } from '../../data/finance'
import { cardFromDescription, reclassifyPatch, valueSummary } from '../../domain/reclassify'
import { formatDateBR } from '../../lib/dates'
import { usePeople } from '../../data/people'
import { labelOf } from '../../domain/categoryTree'
import { groupForReview, type ReviewGroup } from '../../domain/reviewGroups'
import { suggestFromHistory } from '../../domain/suggest'
import { applyRules } from '../../import/classify'
import { autoCategory } from '../../import/autoCategory'
import type { Scope } from '../../domain/types'

const PAGE = 20
interface Choice { cat: string; scope: Scope; always: boolean }
type Special = { mode: 'fatura' | 'transfer' | 'reembolso' | 'pessoa'; target: string }
const SPECIAL_DONE: Record<Special['mode'], string> = {
  fatura: 'pagamento de fatura', transfer: 'transferência entre suas contas', reembolso: 'reembolso (desconta do gasto)', pessoa: 'recebimento de uma pessoa',
}
const gid = (g: ReviewGroup) => `${g.kind}|${g.key}`

/**
 * "A revisar" agrupado por loja: a categoria sugerida já vem marcada, com mais duas opções e "Outra…";
 * Pessoal/Casa; "Lembrar para as próximas compras aqui" (cria a regra) e "Salvar os N".
 */
export function RevisarLote({ rows, history, categories, ownerId, own, wide, onOpen, sourceLabel }: {
  rows: TxRow[]
  /** Abre um lançamento sozinho (a mesma janela da lista) */
  onOpen?: (t: TxRow) => void
  /** Conta ou cartão do lançamento, para a lista "Ver os N" */
  sourceLabel?: (t: TxRow) => string
  /** Todos os lançamentos da pessoa (o que ela já escolheu antes vira sugestão) */
  history: TxRow[]
  categories: Category[]
  ownerId: string
  /** Vendo os próprios dados: aí dá para criar a regra */
  own: boolean
  wide: boolean
}) {
  const rules = useCategoryRules(ownerId)
  const bulk = useBulkUpdate()
  const saveRule = useSaveRule()
  const toast = useToast()
  const [shown, setShown] = useState(PAGE)
  const [choices, setChoices] = useState<Record<string, Partial<Choice>>>({})
  const [busy, setBusy] = useState(false)
  // Lançamentos tirados do lote (ficam no A revisar), lista aberta e "Isto é…" de cada loja
  const [off, setOff] = useState<Record<string, string[]>>({})
  const [open, setOpen] = useState<Record<string, boolean>>({})
  // null = a pessoa fechou o painel (não abre de novo sozinho)
  const [special, setSpecial] = useState<Record<string, Special | null | undefined>>({})
  const people = usePeople(ownerId)
  const accounts = useAccounts(ownerId)
  const cards = useCards(ownerId)
  const reclassify = useReclassify()
  const saveCategory = useSaveCategory()
  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows])
  const deleteRule = useDeleteRuleByPattern()

  /** Guarda como estavam (para o "Desfazer") e quais regras ainda não existiam. */
  function snapshot(ids: string[]) {
    return ids.map((id) => rowById.get(id)).filter((r): r is TxRow => !!r).map((r) => ({
      id: r.id,
      patch: {
        kind: r.kind, category_id: r.category_id, scope: r.scope, needs_review: r.needs_review, account_id: r.account_id,
        card_id: r.card_id, transfer_account_id: r.transfer_account_id, invoice_due: r.invoice_due, person_id: r.person_id, person_cents: r.person_cents,
      },
    }))
  }
  // Regras que o salvar vai criar (apagar no desfazer) ou mudar (voltar como estavam)
  const rulesTouched = (patterns: string[]) => ({
    created: patterns.filter((p) => !(rules.data ?? []).some((r) => r.pattern === p)),
    changed: (rules.data ?? []).filter((r) => patterns.includes(r.pattern))
      .map((r) => ({ pattern: r.pattern, category_id: r.category_id, scope: r.scope, kind: r.kind, person_id: r.person_id })),
  })
  /** "Desfazer" por alguns segundos depois de salvar: volta os lançamentos e apaga a regra que tinha acabado de nascer. */
  function offerUndo(message: string, before: ReturnType<typeof snapshot>, touched: ReturnType<typeof rulesTouched>) {
    toast({
      message, actionLabel: 'Desfazer',
      onAction: () => void (async () => {
        try {
          await reclassify.mutateAsync(before)
          for (const p of touched.created) await deleteRule.mutateAsync({ ownerId, pattern: p })
          for (const r of touched.changed) await saveRule.mutateAsync(r)
          toast({ message: 'Pronto, voltou como estava.' })
        } catch {
          toast({ message: 'Não foi possível desfazer. Confira os lançamentos.' })
        }
      })(),
    })
  }
  const { groups, popular } = useMemo(() => {
    const done = history.filter((t) => !t.needs_review && t.category_id !== null).map(toTx)
    const ruleList = (rules.data ?? []).map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope, kind: r.kind, personId: r.person_id, renameTo: r.rename_to }))
    // Ordem: regra > o que a pessoa já escolheu antes > palavra comum
    const list = groupForReview(rows.map((r) => ({ id: r.id, description: r.description, kind: r.kind, amountCents: r.amount_cents })), (d, kind) =>
      applyRules(d, ruleList)?.categoryId ?? suggestFromHistory(done, d, kind).categoryId ?? autoCategory(d, categories, kind))
    // As categorias mais usadas (opções rápidas além da sugerida)
    const count = new Map<string, number>()
    for (const t of done) if (t.categoryId) count.set(t.categoryId, (count.get(t.categoryId) ?? 0) + 1)
    const top = (kind: 'expense' | 'income') => categories.filter((c) => c.kind === kind && !c.archived)
      .sort((a, b) => (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0)).map((c) => c.id)
    return { groups: list, popular: { expense: top('expense'), income: top('income') } }
  }, [rows, history, categories, rules.data])

  // Pessoal/Casa começa como já está (todos Casa → Casa)
  const scopeById = new Map(rows.map((r) => [r.id, r.scope]))
  const choiceOf = (g: ReviewGroup): Choice => ({
    cat: g.suggestion ?? '', scope: g.ids.every((i) => scopeById.get(i) === 'household') ? 'household' : 'personal', always: true, ...choices[gid(g)],
  })
  const quickOf = (g: ReviewGroup) => [...new Set([g.suggestion, ...popular[g.kind]].filter((x): x is string => !!x))].slice(0, 3)
  const set = (g: ReviewGroup, patch: Partial<Choice>) => setChoices((c) => ({ ...c, [gid(g)]: { ...c[gid(g)], ...patch } }))
  const idsOf = (g: ReviewGroup) => g.ids.filter((i) => !(off[gid(g)] ?? []).includes(i))
  const toggle = (g: ReviewGroup, id: string, on: boolean) => setOff((o) => {
    const cur = o[gid(g)] ?? []
    return { ...o, [gid(g)]: on ? cur.filter((x) => x !== id) : [...cur, id] }
  })
  // Só lançamento da CONTA pode virar pagamento de fatura ou transferência
  const accountRows = (g: ReviewGroup) => idsOf(g).map((i) => rowById.get(i)).filter((r): r is TxRow => !!r && !!r.account_id && !r.card_id)
  const activeCards = (cards.data ?? []).filter((c) => !c.archived)
  const activeAccounts = (accounts.data ?? []).filter((a) => !a.archived)

  const expenseCatOf = (g: ReviewGroup) => {
    const ids = accountRows(g).map((r) => r.category_id).filter((c): c is string => !!c && categories.some((x) => x.id === c && x.kind === 'expense'))
    return ids[0] ?? ''
  }
  function startSpecial(g: ReviewGroup, mode: Special['mode']) {
    const target = mode === 'fatura'
      ? cardFromDescription(g.label, activeCards) ?? (activeCards.length === 1 ? activeCards[0]?.id ?? '' : '')
      : mode === 'reembolso' ? expenseCatOf(g) : ''
    setSpecial((x) => ({ ...x, [gid(g)]: { mode, target } }))
  }
  /** Entrada que estava numa categoria de GASTO: o painel "reembolso" já vem aberto com ela */
  const specialOf = (g: ReviewGroup): Special | null => {
    const v = special[gid(g)]
    if (v !== undefined) return v
    const cat = g.kind === 'income' ? expenseCatOf(g) : ''
    return cat ? { mode: 'reembolso', target: cat } : null
  }

  async function confirmSpecial(g: ReviewGroup) {
    const sp = specialOf(g)
    if (!sp?.target) return
    const op = sp.mode === 'fatura' ? { to: 'card_payment' as const, cardId: sp.target }
      : sp.mode === 'reembolso' ? { to: 'refund' as const, categoryId: sp.target }
        : sp.mode === 'pessoa' ? { to: 'settlement' as const, personId: sp.target }
          : { to: 'transfer' as const, accountId: sp.target }
    const items = accountRows(g).map((r) => ({ id: r.id, patch: reclassifyPatch(r, op) })).filter((x): x is { id: string; patch: NonNullable<typeof x.patch> } => x.patch !== null)
    if (items.length === 0) return toast({ message: sp.mode === 'transfer' ? 'Escolha uma conta diferente da conta dos lançamentos.' : 'Nada para mudar.' })
    setBusy(true)
    const before = snapshot(items.map((x) => x.id))
    const touched = rulesTouched(own && choiceOf(g).always && g.key ? [g.key] : [])
    try {
      await reclassify.mutateAsync(items)
      if (own && choiceOf(g).always && g.key) {
        // Reembolso: a regra guarda a categoria de gasto (a importação já faz virar reembolso); pessoa: regra de recebimento
        await saveRule.mutateAsync(op.to === 'refund' ? { pattern: g.key, category_id: op.categoryId, scope: null, kind: null }
          : op.to === 'settlement' ? { pattern: g.key, category_id: null, scope: null, kind: 'settlement', person_id: op.personId }
            : { pattern: g.key, category_id: null, scope: null, kind: op.to })
      }
      const what = SPECIAL_DONE[sp.mode]
      offerUndo(`${items.length} ${items.length === 1 ? 'lançamento virou' : 'lançamentos viraram'} ${what}.`, before, touched)
      setSpecial((x) => ({ ...x, [gid(g)]: null }))
    } catch {
      toast({ message: 'Não foi possível mudar o tipo. Tente de novo.' })
    } finally {
      setBusy(false)
    }
  }

  // Resgate de investimento: é entrada (a aplicação contou como gasto); usa a categoria "Resgate…", criando se faltar
  async function markResgate(g: ReviewGroup) {
    const found = categories.find((c) => c.kind === 'income' && !c.archived && /resgat/i.test(c.name))
    if (found) return set(g, { cat: found.id })
    const household = categories[0]?.household_id
    if (!household) return
    try {
      const id = await saveCategory.mutateAsync({ household_id: household, name: 'Resgate de investimento', kind: 'income', icon: 'trendingUp', color: 'green' })
      set(g, { cat: id })
      toast({ message: 'Criei a categoria de entrada “Resgate de investimento”.' })
    } catch {
      toast({ message: 'Não foi possível criar a categoria. Escolha em “Outra…”.' })
    }
  }

  async function save(list: ReviewGroup[]) {
    const ready = list.filter((g) => choiceOf(g).cat && idsOf(g).length > 0)
    if (ready.length === 0) return
    setBusy(true)
    let n = 0
    const before = snapshot(ready.flatMap((g) => idsOf(g)))
    const touched = rulesTouched(own ? ready.filter((g) => choiceOf(g).always && g.key).map((g) => g.key) : [])
    try {
      for (const g of ready) {
        const ch = choiceOf(g)
        await bulk.mutateAsync({ ids: idsOf(g), patch: { category_id: ch.cat, needs_review: false, ...(g.kind === 'expense' ? { scope: ch.scope } : {}) } })
        if (own && ch.always && g.key) await saveRule.mutateAsync({ pattern: g.key, category_id: ch.cat, scope: g.kind === 'expense' && ch.scope === 'household' ? 'household' : null })
        n += idsOf(g).length
      }
      offerUndo(`${n} ${n === 1 ? 'lançamento revisado' : 'lançamentos revisados'}.`, before, touched)
    } catch {
      toast({ message: 'Não foi possível salvar. Tente de novo.' })
    } finally {
      setBusy(false)
    }
  }

  // Computador: 1, 2, 3 escolhem a categoria da loja destacada; Enter salva (a próxima loja vira a destacada)
  const [activeId, setActiveId] = useState<string | null>(null)
  const visibleNow = groups.slice(0, shown)
  const active = visibleNow.find((g) => gid(g) === activeId) ?? visibleNow[0] ?? null
  const keysRef = useRef<(e: KeyboardEvent) => void>(() => {})
  const onKey = (e: KeyboardEvent) => {
    if (!wide || !active || busy || e.altKey || e.ctrlKey || e.metaKey) return
    const el = e.target as HTMLElement | null
    if (el && (el.closest('input, select, textarea, [contenteditable], dialog') || (e.key === 'Enter' && el.closest('button, a')))) return
    const quick = quickOf(active)
    if (['1', '2', '3'].includes(e.key)) {
      const c = quick[Number(e.key) - 1]
      if (c) { e.preventDefault(); set(active, { cat: c }) }
    } else if (e.key === 'Enter' && choiceOf(active).cat) {
      e.preventDefault()
      void save([active])
    }
  }
  useEffect(() => { keysRef.current = onKey })
  useEffect(() => {
    const h = (e: KeyboardEvent) => keysRef.current(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  if (groups.length === 0) return <Notice tone="ok">Nada para revisar agrupado. Use “Um a um” para os demais.</Notice>
  const visible = groups.slice(0, shown)
  const readyCount = visible.filter((g) => choiceOf(g).cat).reduce((s, g) => s + idsOf(g).length, 0)
  return (
    <section aria-label="A revisar, agrupados por loja" className="flex flex-col gap-3">
      {wide && <p className="text-xs text-muted">Atalhos: <kbd className="num">1</kbd>, <kbd className="num">2</kbd> e <kbd className="num">3</kbd> escolhem a categoria da loja destacada; <kbd>Enter</kbd> salva e passa para a próxima.</p>}
      <ul className="flex flex-col gap-3">
        {visible.map((g) => {
          const ch = choiceOf(g)
          const total = g.ids.length
          const n = idsOf(g).length
          const isOpen = open[gid(g)] ?? false
          const sp = specialOf(g)
          const canMove = accountRows(g).length > 0
          const quick = quickOf(g)
          const id = `rev-${gid(g)}`
          return (
            <li key={gid(g)} onFocus={() => setActiveId(gid(g))} onPointerDown={() => setActiveId(gid(g))}
              aria-current={wide && active && gid(active) === gid(g) ? 'true' : undefined}
              className={`flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)] ${wide && active && gid(active) === gid(g) ? 'ring-2 ring-brand/60' : ''}`}>
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 id={id} className="min-w-0 truncate font-bold">{displayName(g.label)}</h3>
                <button type="button" aria-expanded={isOpen} aria-controls={`${id}-lista`} onClick={() => setOpen((o) => ({ ...o, [gid(g)]: !isOpen }))}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm text-muted underline-offset-2 hover:underline">
                  {total} {total === 1 ? 'lançamento' : 'lançamentos'}{g.kind === 'income' ? ' · receita' : ''} · <Money cents={g.total} />
                  <span className="font-semibold text-brand">{isOpen ? 'Fechar' : `Ver ${total === 1 ? 'o 1' : `os ${total}`}`}</span>
                </button>
              </div>
              {isOpen && (
                <Detalhe id={`${id}-lista`} label={displayName(g.label)} rows={g.ids.map((i) => rowById.get(i)).filter((r): r is TxRow => !!r)}
                  excluded={off[gid(g)] ?? []} onToggle={(rid, on) => toggle(g, rid, on)} onOpen={onOpen} sourceLabel={sourceLabel} />
              )}
              <p className="-mt-2 text-sm text-muted">{g.suggestion ? 'Sugestão pela descrição' : 'Escolha a categoria'} (vale para {n === 1 ? 'ele' : `os ${n}`}{n < total ? ` marcados de ${total}` : ''}):</p>
              <div className="flex flex-wrap items-center gap-2">
                <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
                  {quick.map((c) => {
                    const cat = categories.find((x) => x.id === c)
                    return (
                      <button key={c} type="button" role="radio" aria-checked={ch.cat === c} onClick={() => set(g, { cat: c })}
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold ${ch.cat === c ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card hover:bg-card2'}`}>
                        {wide && active && gid(active) === gid(g) && <kbd aria-hidden="true" className="num rounded bg-card2 px-1 text-xs text-muted">{quick.indexOf(c) + 1}</kbd>}
                        {cat && <CategoryDot icon={cat.icon} color={cat.color} size={20} />}{labelOf(categories, c)}
                      </button>
                    )
                  })}
                </div>
                <label className="inline-flex">
                  <span className="sr-only">Outra categoria para {displayName(g.label)}</span>
                  <select value={quick.includes(ch.cat) ? '' : ch.cat} onChange={(e) => set(g, { cat: e.target.value })}
                    className={`min-h-11 max-w-56 rounded-full border px-3 text-sm font-semibold ${ch.cat && !quick.includes(ch.cat) ? 'border-brand text-brand' : 'border-line bg-card'}`}>
                    <option value="">Outra…</option>
                    <CategoryOptions categories={categories} kind={g.kind} />
                  </select>
                </label>
              </div>
              {canMove || g.kind === 'income' ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted">{g.kind === 'expense' ? 'Não é gasto?' : 'Não é receita comum?'}</span>
                  {g.kind === 'expense' && canMove && activeCards.length > 0 && (
                    <button type="button" aria-pressed={sp?.mode === 'fatura'} onClick={() => startSpecial(g, 'fatura')}
                      className="min-h-11 rounded-full border border-line px-3 font-semibold hover:bg-card2">Isto é pagamento de fatura</button>
                  )}
                  {g.kind === 'income' && canMove && (
                    <button type="button" aria-pressed={sp?.mode === 'reembolso'} onClick={() => startSpecial(g, 'reembolso')}
                      className="min-h-11 rounded-full border border-line px-3 font-semibold hover:bg-card2">Isto é reembolso de um gasto</button>
                  )}
                  {g.kind === 'income' && canMove && own && (people.data ?? []).some((p) => !p.archived) && (
                    <button type="button" aria-pressed={sp?.mode === 'pessoa'} onClick={() => startSpecial(g, 'pessoa')}
                      className="min-h-11 rounded-full border border-line px-3 font-semibold hover:bg-card2">Isto é recebimento de uma pessoa</button>
                  )}
                  {g.kind === 'income' && (
                    <button type="button" onClick={() => void markResgate(g)} disabled={saveCategory.isPending}
                      className="min-h-11 rounded-full border border-line px-3 font-semibold hover:bg-card2">Isto é resgate de investimento</button>
                  )}
                  {canMove && activeAccounts.length > 1 && (
                    <button type="button" aria-pressed={sp?.mode === 'transfer'} onClick={() => startSpecial(g, 'transfer')}
                      className="min-h-11 rounded-full border border-line px-3 font-semibold hover:bg-card2">Isto é transferência entre minhas contas</button>
                  )}
                </div>
              ) : null}
              {sp && (
                <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-card2 p-3">
                  <label className="flex min-w-0 flex-col gap-1 text-sm">
                    <span className="font-medium">{sp.mode === 'fatura' ? 'Fatura de qual cartão?' : sp.mode === 'reembolso' ? 'Reembolso de qual gasto?'
                      : sp.mode === 'pessoa' ? 'Quem pagou?' : g.kind === 'expense' ? 'Foi para qual conta?' : 'Veio de qual conta?'}</span>
                    <select value={sp.target} onChange={(e) => setSpecial((x) => ({ ...x, [gid(g)]: { ...sp, target: e.target.value } }))}
                      aria-label={sp.mode === 'reembolso' ? `Categoria do reembolso: ${displayName(g.label)}` : undefined}
                      className="min-h-11 rounded-xl border border-line bg-card px-3">
                      <option value="">Escolha…</option>
                      {sp.mode === 'fatura'
                        ? activeCards.map((c) => <option key={c.id} value={c.id}>{c.nickname}{c.last4 ? ` · final ${c.last4}` : ''}</option>)
                        : sp.mode === 'reembolso' ? <CategoryOptions categories={categories} kind="expense" />
                          : sp.mode === 'pessoa' ? (people.data ?? []).filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)
                            : activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
                    </select>
                  </label>
                  <Button type="button" disabled={!sp.target || busy} onClick={() => void confirmSpecial(g)}>
                    Confirmar ({accountRows(g).length})
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setSpecial((x) => ({ ...x, [gid(g)]: null }))}>Cancelar</Button>
                  <p className="w-full text-xs text-muted">
                    {sp.mode === 'fatura' ? 'Sai dos gastos (as compras já estão na fatura) e abate a fatura do cartão.'
                      : sp.mode === 'reembolso' ? 'Alguém te devolveu o dinheiro de uma compra: fica nesta categoria e desconta do gasto. Não conta como receita.'
                        : sp.mode === 'pessoa' ? 'Abate o que a pessoa te deve no “A receber”. Não conta como receita.'
                          : 'Não conta como gasto nem como entrada.'}
                    {accountRows(g).length < n ? ' Só os lançamentos da conta mudam.' : ''}
                  </p>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  {g.kind === 'expense' && (
                    <div role="radiogroup" aria-label={`Pessoal ou Casa: ${displayName(g.label)}`} className="grid grid-cols-2 rounded-full bg-card2 p-1">
                      {([['personal', 'Pessoal'], ['household', 'Casa']] as const).map(([k, label]) => (
                        <button key={k} type="button" role="radio" aria-checked={ch.scope === k} onClick={() => set(g, { scope: k })}
                          className={`min-h-10 min-w-24 rounded-full px-3 text-sm font-semibold ${ch.scope === k ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted'}`}>{label}</button>
                      ))}
                    </div>
                  )}
                  {own && g.key && (
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" className="size-5" checked={ch.always} onChange={(e) => set(g, { always: e.target.checked })} />
                      Lembrar para as próximas compras aqui
                    </label>
                  )}
                </div>
                {(wide || visible.length === 1) && (
                  <Button type="button" disabled={!ch.cat || busy || n === 0} onClick={() => void save([g])}>Salvar {n === 1 ? 'o 1' : `os ${n}`}</Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {groups.length > shown && (
        <Button variant="secondary" type="button" onClick={() => setShown((x) => x + PAGE)}>Mostrar mais lojas ({groups.length - shown})</Button>
      )}
      {!wide && visible.length > 1 && (
        <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20">
          <Button type="button" className="w-full shadow-lg" disabled={readyCount === 0 || busy} onClick={() => void save(visible)}>
            {busy ? 'Salvando…' : `Salvar os ${readyCount}`}
          </Button>
        </div>
      )}
    </section>
  )
}

/** "Ver os N": cada lançamento da loja com data, origem e valor; desmarcar tira do lote. */
function Detalhe({ id, label, rows, excluded, onToggle, onOpen, sourceLabel }: {
  id: string; label: string; rows: TxRow[]; excluded: string[]
  onToggle: (id: string, on: boolean) => void
  onOpen?: ((t: TxRow) => void) | undefined
  sourceLabel?: ((t: TxRow) => string) | undefined
}) {
  const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date))
  const sum = valueSummary(rows.map((r) => r.amount_cents))
  return (
    <div id={id} className="rounded-2xl border border-line">
      <ul aria-label={`Lançamentos de ${label}`} className="divide-y divide-line">
        {sorted.map((r) => {
          const on = !excluded.includes(r.id)
          return (
            <li key={r.id} className={`flex min-w-0 items-center gap-3 px-3 py-2 ${on ? '' : 'opacity-60'}`}>
              <input type="checkbox" className="size-5 shrink-0" checked={on} onChange={(e) => onToggle(r.id, e.target.checked)}
                aria-label={`Incluir o de ${formatDateBR(r.date)} no lote`} />
              <span className="num w-12 shrink-0 text-sm text-muted">{formatDateBR(r.date).slice(0, 5)}</span>
              <span className="min-w-0 flex-1">
                {sourceLabel && <span className="block truncate text-sm">{sourceLabel(r)}</span>}
                {r.description !== label && <span className="block truncate text-xs text-muted">{r.description}</span>}
              </span>
              <Money cents={r.amount_cents} className="shrink-0 text-sm font-semibold" />
              {onOpen && (
                <button type="button" onClick={() => onOpen(r)} aria-label={`Abrir o lançamento de ${formatDateBR(r.date)}`}
                  className="min-h-11 shrink-0 rounded-full px-2 text-sm font-semibold text-brand hover:underline">Abrir ›</button>
              )}
            </li>
          )
        })}
      </ul>
      {sum && rows.length > 1 && (
        <p className="border-t border-line px-3 py-2 text-xs text-muted">
          Menor <Money cents={sum.min} /> · Maior <Money cents={sum.max} /> · Média <Money cents={sum.avg} />
        </p>
      )}
    </div>
  )
}
