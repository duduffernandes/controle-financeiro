import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  useBulkUpdate, useCategoryRules, useMarkRulesUsed, useRunImport, useSaveRule, useUpdateAccountReference, useUpdateLimit,
  type AccountRow, type CardRow, type Category, type toTx,
} from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { displayName } from '../../domain/cleanName'
import { sameInFile, type DoubtKind } from '../../domain/importSections'
import { sectionSummary } from '../../domain/importScreen'
import { ruleMatches } from '../../domain/ruleEditor'
import { ruleUses } from '../../domain/ruleInsights'
import { currentBalance } from '../../domain/rules'
import { normalizeText } from '../../domain/search'
import { merchantKey } from '../../domain/suggest'
import { applyRules, suggestReceipt, type ImportKind } from '../../import/classify'
import { buildPlan, editPatch, type Decision, type ReviewRow, type Source } from '../../import/plan'
import type { ParseResult } from '../../import/types'
import { formatDateBR } from '../../lib/dates'
import { KIND_LABEL } from '../../lib/labels'
import { CategoryOptions } from '../CategorySelect'
import { Icon } from '../icons'
import { Money } from '../Money'
import { useHideMobileNav } from '../layout/hideNav'
import { Sheet } from '../layout/Sheet'
import { TwoCol } from '../layout/TwoCol'
import { Badge, Panel, Tile, Tiles } from '../plan/parts'
import { Button, Notice, Vazio } from '../ui'
import { usePeople } from '../../data/people'
import { useAReceber } from '../casa/useAReceber'
import { CartaoDuvida, Secao, faixa, linkBtn, type AcaoDuvida } from './Secoes'
import type { PlanCounts } from '../../import/plan'

export interface ImportDone {
  batchId: string; inserted: number; skipped: number; updated: number; deleted: number; counts: PlanCounts
  noCategory: number; household: number; descriptions: string[]
}

/** "Sumiu do arquivo": veio numa importação anterior da mesma origem e não veio agora */
export interface MissingItem { id: string; date: string; description: string; signedCents: number; since: string | null }
/** Última importação desta origem (antes desta) */
export interface LastImport { createdAt: string; periodEnd: string | null; newCount: number }

const ACCOUNT_KINDS: ImportKind[] = ['expense', 'income', 'refund', 'transfer', 'card_payment', 'settlement', 'ignore']
const CARD_KINDS: ImportKind[] = ['expense', 'refund', 'card_payment', 'ignore']
const kindLabel = (k: ImportKind) => (k === 'ignore' ? 'Ignorar' : KIND_LABEL[k])
const select = 'min-h-11 w-full min-w-0 rounded-xl border border-line bg-card px-3 text-sm text-ink'
const hasCategory = (k: ImportKind) => k === 'expense' || k === 'income' || k === 'refund'
const dm = (iso: string) => formatDateBR(iso.slice(0, 10)).slice(0, 5)
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Passo 3: o arquivo em três seções — Dúvidas do app, Novos e Já no app. */
export function Conferir({ parsed, initialRows, source, account, accounts, cards, categories, stored, missing, lastImport, gap, fileName, onCancel, onDone, wide }: {
  parsed: ParseResult
  initialRows: ReviewRow[]
  source: Source
  account: AccountRow | null
  accounts: AccountRow[]
  cards: CardRow[]
  categories: Category[]
  stored: ReturnType<typeof toTx>[]
  missing: MissingItem[]
  lastImport: LastImport | null
  gap: { from: string; to: string } | null
  fileName: string
  onCancel: () => void
  onDone: (r: ImportDone) => void
  wide: boolean
}) {
  const run = useRunImport()
  const markUsed = useMarkRulesUsed()
  const bulkUpdate = useBulkUpdate()
  const viewerId = useViewer().meId
  const rules = useCategoryRules(viewerId)
  const people = usePeople(viewerId).data ?? []
  // Quanto cada pessoa deve no total (para "Parece o acerto da …"): mês bem no futuro = tudo é "de antes"
  const aReceber = useAReceber(viewerId, '9999-12')
  const openByPerson = useMemo(() => aReceber.list.map((x) => ({ personId: x.person.id, due: x.m.due })).filter((x) => x.due > 0), [aReceber.list])
  const saveRule = useSaveRule()
  const updateRef = useUpdateAccountReference()
  const updateLimit = useUpdateLimit()
  const fileLimit = source.type === 'card' ? parsed.card?.creditLimitCents ?? null : parsed.accountLimitCents ?? null
  const savedLimit = source.type === 'card' ? cards.find((c) => c.id === source.id)?.credit_limit_cents ?? null : account?.overdraft_limit_cents ?? null
  const [useLimit, setUseLimit] = useState(true)
  const [rows, setRows] = useState(initialRows)
  const [touched, setTouched] = useState<Set<number>>(() => new Set())
  const [remember, setRemember] = useState<Set<number>>(() => new Set())
  /** "Fazer sempre assim" numa loja com lançamentos antigos em outra categoria: mudar os antigos também? */
  const [past, setPast] = useState<Map<number, 'future' | 'past'>>(() => new Map())
  const [missingDecision, setMissingDecision] = useState<Map<string, Decision | null>>(() => new Map())
  const [seenSame, setSeenSame] = useState<Set<string>>(() => new Set())
  const [showExisting, setShowExisting] = useState(false)
  const [existingOk, setExistingOk] = useState(false)
  const [q, setQ] = useState('')
  const [lote, setLote] = useState(false)
  const [useLedger, setUseLedger] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const personApplied = useRef(false)
  // No celular a barra "Ações em lote / Importar" fica no lugar da barra de baixo
  useHideMobileNav(!wide)

  // Pix recebido com o valor que UMA pessoa deve vira dúvida "Parece o acerto da …" (quando o A receber carrega)
  useEffect(() => {
    if (personApplied.current || openByPerson.length === 0 || source.type !== 'account') return
    personApplied.current = true
    setRows((old) => old.map((r) => {
      if (r.section !== 'new' || r.kind !== 'income') return r
      const who = suggestReceipt(r.row, openByPerson)
      return who ? { ...r, section: 'doubt', doubt: 'person', include: false, personId: who } : r
    }))
  }, [openByPerson, source.type])

  const ruleList = useMemo(() => (rules.data ?? []).map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope, kind: r.kind, personId: r.person_id, renameTo: r.rename_to })), [rules.data])
  const missingList = useMemo(() => missing.map((m) => ({ id: m.id, decision: missingDecision.get(m.id) ?? null })), [missing, missingDecision])
  const plan = useMemo(() => buildPlan(rows, source, missingList), [rows, source, missingList])
  const edited = (r: ReviewRow) => r.section === 'existing' && Object.keys(editPatch(r)).length > 0
  const summary = sectionSummary(rows.map((r) => ({ ...r, edited: edited(r) })), missingList.filter((m) => m.decision === null).length)
  const noCategory = plan.inserts.filter((i) => i.needs_review).length
  const kinds = source.type === 'card' ? CARD_KINDS : ACCOUNT_KINDS
  const groupsSame = useMemo(() => sameInFile(parsed.rows).filter((g) => g.every((i) => rows[i]?.section !== 'existing')), [parsed.rows, rows])
  const sameIdx = new Set(groupsSame.flat())

  // Saldo do banco no fim do extrato × saldo do app depois desta importação
  const ledger = parsed.ledgerBalance
  const reconciliation = useMemo(() => {
    if (!account || !ledger) return null
    const planned = plan.inserts.map((p, i) => ({
      id: `novo-${i}`, ownerId: account.owner_id, kind: p.kind, scope: p.scope, date: p.date, amountCents: p.amount_cents,
      accountId: p.account_id, cardId: p.card_id, transferAccountId: p.transfer_account_id, direction: p.direction,
      categoryId: p.category_id, description: p.description, installmentNumber: p.installment_number,
      installmentTotal: p.installment_total, outsideAverage: false,
    }))
    const ref = { id: account.id, ownerId: account.owner_id, referenceBalanceCents: account.reference_balance_cents, referenceDate: account.reference_date }
    const app = currentBalance(ref, [...stored, ...planned], ledger.date)
    return { app, bank: ledger.cents, diff: ledger.cents - app }
  }, [account, ledger, plan.inserts, stored])

  function update(index: number, patch: Partial<ReviewRow>, propagate = false) {
    setTouched((old) => new Set(old).add(index))
    setRows((old) => {
      const next = [...old]
      const cur = next[index]
      if (!cur) return old
      next[index] = { ...cur, ...patch }
      if (propagate && patch.categoryId !== undefined && cur.section === 'new') {
        // Mesma categoria para os outros Novos da mesma loja que você ainda não mexeu
        const key = merchantKey(cur.row.description)
        next.forEach((r, i) => {
          if (i !== index && r.section === 'new' && !touched.has(i) && key && merchantKey(r.row.description) === key && r.kind === cur.kind) next[i] = { ...r, categoryId: patch.categoryId ?? null }
        })
      }
      return next
    })
  }

  const needle = normalizeText(q.trim())
  const matches = (r: ReviewRow) => !needle || normalizeText(`${r.row.description} ${displayName(r.row.description)}`).includes(needle)
    || String(Math.abs(r.row.signedCents) / 100).replace('.', ',').includes(needle.replace('r$', '').trim())
  const indexed = rows.map((r, i) => ({ r, i })).filter(({ r }) => matches(r))
  const doubts = indexed.filter(({ r }) => r.section === 'doubt')
  const fresh = indexed.filter(({ r }) => (r.section ?? 'new') === 'new')
  const existing = indexed.filter(({ r }) => r.section === 'existing')
  const errorLines = new Map(plan.errors.map((e) => [e.line, e.message]))

  /** Ações em lote valem para os Novos mostrados agora. */
  function bulk(patch: (r: ReviewRow) => Partial<ReviewRow> | null) {
    const ids = new Set(fresh.map((v) => v.i))
    setRows((old) => old.map((r, i) => { const p = ids.has(i) ? patch(r) : null; return p ? { ...r, ...p } : r }))
    setTouched((old) => new Set([...old, ...ids]))
    setLote(false)
  }
  const markAll = (include: boolean) => setRows((old) => old.map((r) => (r.section === 'new' || r.section === undefined) ? { ...r, include: include && r.kind !== 'ignore' } : r))

  /** Lançamentos antigos da mesma loja em outra categoria (para a pergunta do "Fazer sempre assim") */
  function oldOnes(r: ReviewRow) {
    const pattern = merchantKey(r.row.description)
    if (!pattern || !r.categoryId || !hasCategory(r.kind)) return []
    const self = r.status.kind !== 'new' && 'txId' in r.status ? r.status.txId : null
    return ruleMatches(pattern, r.categoryId, stored).toChange.filter((t) => t.id !== self && t.kind === r.kind)
  }

  const doubtRef = useRef<HTMLDivElement>(null)
  // Atalhos no computador: N = Novos, J = Já no app, D = Dúvidas (fora de campos e janelas)
  useEffect(() => {
    if (!wide) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.ctrlKey || e.metaKey || e.altKey || !t || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(t.tagName) || t.closest('dialog')) return
      const k = e.key.toLowerCase()
      const id = k === 'n' ? 'novos' : k === 'j' ? 'ja-no-app' : k === 'd' ? 'duvidas' : null
      if (!id) return
      if (id === 'ja-no-app') setShowExisting(true)
      e.preventDefault()
      window.setTimeout(() => document.getElementById(`${id}-titulo`)?.focus(), 0)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [wide])

  const goTo = (id: string) => {
    if (id === 'ja-no-app') setShowExisting(true)
    window.setTimeout(() => {
      const el = document.getElementById(`${id}-titulo`)
      el?.scrollIntoView({ block: 'start' })
      el?.focus({ preventScroll: true })
    }, 0)
  }

  async function confirm() {
    setError(null)
    if (summary.open > 0) return goTo('duvidas')
    if (plan.errors.length > 0) return setError(`Corrija ${plan.errors.length} linha(s) marcada(s) antes de importar.`)
    const dates = parsed.rows.map((r) => r.date).sort()
    try {
      const result = await run.mutateAsync({
        batch: {
          account_id: source.type === 'account' ? source.id : null, card_id: source.type === 'card' ? source.id : null,
          format: parsed.format, bank: parsed.bank?.slice(0, 40) ?? null,
          period_start: dates[0] ?? null, period_end: dates[dates.length - 1] ?? null, file_name: fileName,
        },
        inserts: plan.inserts, updates: plan.updates, deletes: plan.deletes, counts: plan.counts,
      })
      // Uso das regras: só conta a linha que ficou com a categoria que a regra deu
      const used = ruleUses(plan.inserts.filter((t) => t.category_id !== null && applyRules(t.description, ruleList)?.categoryId === t.category_id).map((t) => t.description), ruleList)
      const uses = (rules.data ?? []).filter((r) => used.has(r.pattern)).map((r) => ({ id: r.id, count: r.use_count + (used.get(r.pattern) ?? 0) }))
      if (uses.length > 0) await markUsed.mutateAsync(uses).catch(() => undefined)
      for (const i of remember) {
        const r = rows[i]
        const pattern = r ? merchantKey(r.row.description) : ''
        // Na conta, a regra também lembra o TIPO (ideia 7): transferência e pagamento de fatura não têm categoria
        // "A receber": Pix recebido de uma pessoa vira regra de recebimento (kind settlement + pessoa)
        if (r && pattern && r.kind === 'settlement' && r.personId && source.type === 'account') {
          await saveRule.mutateAsync({ pattern, category_id: null, scope: null, kind: 'settlement', person_id: r.personId }).catch(() => undefined)
          continue
        }
        const kind = source.type === 'account' && r && r.kind !== 'ignore' && r.kind !== 'settlement' ? r.kind : null
        const noCat = kind === 'transfer' || kind === 'card_payment'
        const person_id = r && (r.kind === 'expense' || r.kind === 'refund') && r.scope === 'personal' ? r.personId : null
        if (r && pattern && (r.categoryId || noCat || person_id)) await saveRule.mutateAsync({ pattern, category_id: noCat ? null : r.categoryId, scope: r.kind === 'expense' || r.kind === 'refund' ? r.scope : null, kind, person_id }).catch(() => undefined)
        // "Mudar os antigos também": só a categoria (Pessoal/Casa de lançamento antigo nunca muda sozinho)
        if (r && r.categoryId && past.get(i) === 'past') {
          const ids = oldOnes(r).map((t) => t.id)
          if (ids.length > 0) await bulkUpdate.mutateAsync({ ids, patch: { category_id: r.categoryId, needs_review: false } }).catch(() => undefined)
        }
      }
      if (account && ledger && useLedger) await updateRef.mutateAsync({ id: account.id, cents: ledger.cents, date: ledger.date }).catch(() => undefined)
      if (fileLimit !== null && fileLimit !== savedLimit && useLimit) {
        await updateLimit.mutateAsync({ kind: source.type === 'card' ? 'card' : 'account', id: source.id, cents: fileLimit }).catch(() => undefined)
      }
      onDone({
        ...result, noCategory,
        household: plan.inserts.filter((t) => t.scope === 'household').length,
        descriptions: plan.inserts.map((t) => t.description),
      })
    } catch {
      setError('Não foi possível salvar a importação. Se algo chegou a ser salvo, aparece em “Importações anteriores” e pode ser desfeito.')
    }
  }

  const n = plan.inserts.length
  const m = plan.updates.length + plan.deletes.length
  const work = [n > 0 ? `Importar ${plural(n, 'novo', 'novos')}` : '', m > 0 ? `${n > 0 ? 'salvar' : 'Salvar'} ${plural(m, 'alteração', 'alterações')}` : ''].filter(Boolean).join(' · ')
  const confirmLabel = run.isPending ? 'Salvando…'
    : summary.open > 0 ? `Responda ${summary.open === 1 ? 'a dúvida' : `as ${summary.open} dúvidas`}`
      : work || 'Registrar conferência'
  const confirmSub = summary.open > 0 && work ? `depois: ${work.charAt(0).toLowerCase()}${work.slice(1)}` : null

  // ----- topo: resumo em números que levam às seções, conferência do total, buraco, busca -----
  const chip = (id: string, tone: 'warn' | 'ok' | 'muted', label: string) => (
    <button type="button" onClick={() => goTo(id)}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-bold ${tone === 'warn' ? 'border-warn/30 bg-warn-bg text-warn' : tone === 'ok' ? 'border-ok/30 bg-ok-bg text-ok' : 'border-line bg-card2 text-muted'}`}>
      <Icon name={tone === 'warn' ? 'risk' : tone === 'ok' ? 'plus' : 'check'} size={16} />{label}
    </button>
  )
  const stated = parsed.card?.statedTotalCents ?? null
  const barra = (
    <section aria-label="Números do arquivo" className="flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        <span className="text-sm font-semibold text-muted">{plural(summary.total, 'linha', 'linhas')} no arquivo</span>
        {summary.doubts > 0 && chip('duvidas', 'warn', plural(summary.doubts, 'dúvida', 'dúvidas'))}
        {chip('novos', 'ok', plural(summary.fresh, 'novo', 'novos'))}
        {chip('ja-no-app', 'muted', `${summary.existing} já no app`)}
      </div>
      {stated !== null && !parsed.warnings.some((w) => /total/i.test(w)) && (
        <Notice tone="ok"><span className="font-semibold">Total da fatura:</span> <Money cents={stated} />{parsed.card?.due ? ` · vence ${dm(parsed.card.due)}` : ''}</Notice>
      )}
      {parsed.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
      {gap && (
        <Notice tone="warn">
          <span className="font-semibold">Faltam dias?</span> A última importação {source.type === 'card' ? 'deste cartão' : 'desta conta'} ia até {dm(lastImport?.periodEnd ?? gap.from)};
          este arquivo começa depois. Confira {gap.from === gap.to ? dm(gap.from) : `de ${dm(gap.from)} a ${dm(gap.to)}`}.
        </Notice>
      )}
      <label className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 text-sm text-muted">
        <Icon name="search" size={16} />
        <span className="sr-only">Procurar neste arquivo</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar neste arquivo (nome ou valor)"
          className="min-h-10 min-w-0 flex-1 bg-transparent text-ink outline-none" />
      </label>
    </section>
  )

  // ----- Dúvidas do app -----
  function doubtCard(r: ReviewRow, i: number) {
    const name = displayName(r.row.description)
    const val = <Money cents={r.row.signedCents} signed className="num font-semibold" />
    const choose = (key: string | null) => update(i, { decision: key as Decision | null })
    const st = r.status
    let title: ReactNode = name
    let body: ReactNode = null
    let actions: AcaoDuvida[] = []
    const kind: DoubtKind | null = r.doubt ?? null
    if (kind === 'value' && st.kind === 'changed') {
      title = <>Valor mudou · {name} · {dm(r.row.date)}</>
      body = <>No app: <Money cents={st.oldCents} signed className="num line-through" /> → no arquivo: {val}. O banco às vezes ajusta alguns centavos.</>
      actions = [{ key: 'a', label: 'Atualizar o valor', primary: true }, { key: 'b', label: 'Manter o do app' }, { key: 'c', label: 'É outra compra' }]
    } else if (kind === 'refund' && r.refundOf) {
      title = <>Parece um estorno · {name} · {dm(r.row.date)}</>
      body = <>{val}, mesmo valor da compra de {dm(r.refundOf.date)}. Se for, entra como Reembolso na mesma categoria da compra.</>
      actions = [{ key: 'a', label: `É o estorno da compra de ${dm(r.refundOf.date)}`, primary: true }, { key: 'b', label: 'É outra coisa' }]
    } else if (kind === 'manual' && st.kind === 'match') {
      title = <>Lançado à mão · {name} · {dm(r.row.date)}</>
      body = <>Você lançou à mão “{displayName(st.description)}” em {dm(st.date)} com o mesmo valor ({val}). Se for o mesmo, ele fica com o seu nome e a categoria, e o resto vem do arquivo.</>
      actions = [{ key: 'a', label: 'É o mesmo (não duplica)', primary: true }, { key: 'b', label: 'São diferentes' }]
    } else if (kind === 'total' && st.kind === 'match') {
      const inst = r.installment
      title = <>Compra parcelada lançada pelo total · {name}</>
      body = <>Parece a compra de <Money cents={st.oldCents} signed className="num font-semibold" /> que você lançou à mão em {dm(st.date)}.
        {inst && <> Se for, ela vira a parcela {inst.number} de {inst.total} ({val}) e as próximas aparecem como previstas nas faturas seguintes.</>}</>
      actions = [{ key: 'a', label: 'É essa compra', primary: true }, { key: 'b', label: 'São diferentes' }]
    } else if (kind === 'person') {
      const who = people.find((p) => p.id === r.personId)?.name ?? 'pessoa'
      title = <>Parece o acerto da {who}</>
      body = <>Pix recebido de {val} em {dm(r.row.date)}, o mesmo valor que a {who} deve no A receber.</>
      actions = [{ key: 'a', label: `É o acerto da ${who}`, primary: true }, { key: 'b', label: 'É outra coisa' }]
    }
    return <CartaoDuvida key={i} title={title} actions={actions} chosen={r.decision ?? null} onChoose={choose}>{body}</CartaoDuvida>
  }
  const missingCard = (mi: MissingItem) => (
    <CartaoDuvida key={mi.id} title={<>Sumiu do arquivo · {displayName(mi.description)} · {dm(mi.date)} · <Money cents={mi.signedCents} signed className="num" /></>}
      actions={[{ key: 'a', label: 'Manter', primary: true }, { key: 'b', label: 'Apagar do app' }]}
      chosen={missingDecision.get(mi.id) ?? null}
      onChoose={(k) => setMissingDecision((old) => new Map(old).set(mi.id, k as Decision | null))}>
      Veio numa importação anterior{mi.since ? ` (${dm(mi.since)})` : ''}, mas não está neste arquivo. Pode ter sido cancelada.
    </CartaoDuvida>
  )
  const sameNotices = groupsSame.map((g) => {
    const first = parsed.rows[g[0] ?? 0]
    const key = g.join('-')
    if (!first || seenSame.has(key)) return null
    return (
      <Notice key={key} tone="info">
        <span className="font-semibold">Compras iguais:</span> {g.length} compras de <Money cents={Math.abs(first.signedCents)} /> em {dm(first.date)} em {displayName(first.description)}.
        {' '}Todas vão entrar. Se não reconhece alguma, fale com o banco.{' '}
        <button type="button" className="font-semibold text-brand" onClick={() => setSeenSame((old) => new Set(old).add(key))}>Ok, entendi</button>
      </Notice>
    )
  })
  const temDuvida = doubts.length > 0 || missing.length > 0 || sameNotices.some(Boolean) || parsed.unreadable.length > 0
  const secDuvidas = temDuvida && (
    <Secao id="duvidas" tone="warn" icon="risk" title="Dúvidas do app"
      count={summary.open > 0 ? `${summary.open} para responder` : 'tudo respondido'}>
      <div ref={doubtRef} className="flex flex-col gap-3 p-3">
        {(doubts.length > 0 || missing.length > 0) && <ul className="flex flex-col gap-3">{doubts.map(({ r, i }) => doubtCard(r, i))}{missing.map(missingCard)}</ul>}
        {sameNotices}
        {parsed.unreadable.length > 0 && (
          <Notice tone="warn">
            <p className="font-medium">{parsed.unreadable.length} linha(s) não puderam ser lidas e NÃO serão importadas:</p>
            <ul className="mt-1 list-disc pl-5">
              {parsed.unreadable.slice(0, 20).map((u) => <li key={u.line}>Linha {u.line}: {u.reason} — <span className="break-all text-muted">{u.raw}</span></li>)}
            </ul>
            <p className="mt-1">Se forem importantes, lance à mão.</p>
          </Notice>
        )}
      </div>
    </Secao>
  )

  // ----- Novos -----
  const secNovos = (
    <Secao id="novos" tone="ok" icon="plus" title="Novos" count={`${summary.marked} de ${summary.fresh} marcados`}
      right={summary.fresh > 0 && <>
        <button type="button" className={linkBtn} onClick={() => markAll(true)}>Marcar todos</button>
        <button type="button" className={linkBtn} onClick={() => markAll(false)}>Desmarcar todos</button>
        {wide && <button type="button" className={linkBtn} onClick={() => setLote(true)}>Ações em lote</button>}
      </>}>
      {summary.fresh === 0 ? (
        <div className="p-4"><Vazio icon="check">Nenhum lançamento novo neste arquivo. Confira abaixo os que já estão no app.</Vazio></div>
      ) : fresh.length === 0 ? <p className="p-4 text-sm text-muted">Nada com essa busca.</p> : (
        <ul className="flex flex-col divide-y divide-line">{fresh.map(({ r, i }) => linha(r, i))}</ul>
      )}
    </Secao>
  )

  // ----- Já no app -----
  const changedCount = summary.edited
  const secJa = summary.existing > 0 && (
    <Secao id="ja-no-app" tone="muted" icon="check" title="Já no app"
      count={`${summary.existing}${changedCount ? ` · ${plural(changedCount, 'alterado', 'alterados')}` : existingOk ? ' · conferido' : ''}`}
      right={<button type="button" className={linkBtn} aria-expanded={showExisting} onClick={() => setShowExisting((v) => !v)}>{showExisting ? 'Recolher' : 'Ver todos'}</button>}>
      {!showExisting ? (
        <p className="flex flex-wrap items-center gap-2 p-4 text-sm text-muted">
          {plural(summary.existing, 'lançamento deste arquivo já está', 'lançamentos deste arquivo já estão')} no app e não {summary.existing === 1 ? 'entra' : 'entram'} de novo.
          <button type="button" className="font-semibold text-brand" onClick={() => setShowExisting(true)}>Conferir as categorias</button>
        </p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-line">{existing.map(({ r, i }) => linha(r, i))}</ul>
          <div className="flex flex-wrap items-center gap-2 border-t border-line p-3 text-sm text-muted">
            {existingOk ? <span className="inline-flex items-center gap-1 font-semibold text-ok"><Icon name="check" size={16} />Conferido</span>
              : <button type="button" className={linkBtn} onClick={() => { setExistingOk(true); setShowExisting(false) }}>Está tudo certo</button>}
          </div>
        </>
      )}
    </Secao>
  )

  const cols = 'lg:grid lg:grid-cols-[1.75rem_3rem_minmax(0,1fr)_minmax(0,1.15fr)_8.25rem_6.75rem] lg:items-center lg:gap-3'

  function linha(r: ReviewRow, i: number) {
    const err = errorLines.get(r.row.line)
    const isExisting = r.section === 'existing'
    const active = isExisting || (r.include && r.action === 'insert')
    const canHousehold = r.kind === 'expense' || r.kind === 'refund'
    const key = merchantKey(r.row.description)
    // Já no app: o nome é o que está no app (o que a pessoa deu); o do arquivo fica embaixo
    const name = displayName(isExisting && r.stored ? r.stored.description : r.row.description)
    const changed = isExisting && edited(r)
    const st = r.status
    const legenda = isExisting
      ? st.kind === 'match' ? 'lançado à mão · ajustado pelo arquivo'
        : st.kind === 'duplicate' ? (st.reason === 'other_side' ? 'pela outra conta' : st.since ? `por arquivo em ${dm(st.since)}` : 'lançado à mão · ajustado pelo arquivo')
          : null
      : null
    const origem = !isExisting && r.categoryId && r.categorySource
      ? r.categorySource.kind === 'rule' ? `pela regra “${r.categorySource.pattern}”` : r.categorySource.kind === 'history' ? 'pelo histórico' : 'sugestão do app'
      : null
    const antes = changed && r.stored?.categoryId !== r.categoryId ? categories.find((c) => c.id === r.stored?.categoryId)?.name : undefined
    const badges = (
      <>
        {!isExisting && r.include && <Badge tone="ok">Novo</Badge>}
        {isExisting && <Badge tone="muted">Já no app</Badge>}
        {changed && <Badge tone="warn">Alterado</Badge>}
        {!isExisting && r.include && r.categoryId === null && hasCategory(r.kind) && <Badge tone="warn">Sem categoria</Badge>}
        {sameIdx.has(i) && <Badge tone="warn">Compra igual no mesmo dia</Badge>}
        {r.installment && (
          <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${r.installment.number === r.installment.total ? 'bg-ok-bg text-ok' : 'bg-[#efe8ff] text-[#5b3ab8] dark:bg-[#2a2148] dark:text-[#c4b5fd]'}`}>
            Parcela {r.installment.number} de {r.installment.total}{r.installment.number === r.installment.total ? ' · última' : ''}
          </span>
        )}
      </>
    )
    const marca = isExisting
      ? <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-card2 text-muted"><Icon name="check" size={14} /></span>
      : <input type="checkbox" className="size-5 shrink-0" checked={r.include} aria-label={`Importar ${name}`} onChange={(e) => update(i, { include: e.target.checked })} />
    const categoria = !active ? <span className="text-sm text-muted">—</span>
      : hasCategory(r.kind) ? (
        <div className="flex min-w-0 flex-col gap-0.5">
          <select className={`${select} ${r.categoryId === null ? 'border-warn bg-warn-bg font-semibold text-warn' : ''}`} aria-label={`Categoria de ${name}`} value={r.categoryId ?? ''}
            onChange={(e) => update(i, { categoryId: e.target.value || null }, true)}>
            <option value="">Escolha a categoria</option>
            <CategoryOptions categories={categories} kind={r.kind === 'income' ? 'income' : 'expense'} keep={r.categoryId} />
          </select>
          {origem && <span className="text-xs text-muted">{origem}</span>}
        </div>
      ) : isExisting ? <span className="text-sm text-muted">{kindLabel(r.kind)}</span>
        : r.kind === 'transfer' ? (
          <select className={select} aria-label="Outra conta" value={r.counterpartId ?? ''} onChange={(e) => update(i, { counterpartId: e.target.value || null })}>
            <option value="">{r.row.signedCents < 0 ? 'Para qual conta?' : 'De qual conta?'}</option>
            {accounts.filter((a) => a.id !== source.id).map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
          </select>
        ) : r.kind === 'card_payment' ? (source.type === 'card' ? (
          <select className={select} aria-label="Conta que pagou" value={r.counterpartId ?? ''} onChange={(e) => update(i, { counterpartId: e.target.value || null })}>
            <option value="">Qual conta pagou?</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
          </select>
        ) : (
          <select className={select} aria-label="Cartão pago" value={r.counterpartId ?? ''} onChange={(e) => update(i, { counterpartId: e.target.value || null })}>
            <option value="">Qual cartão?</option>
            {cards.map((c) => <option key={c.id} value={c.id}>{c.nickname}</option>)}
          </select>
        )) : <span className="text-sm text-muted">—</span>
    const escopo = active && canHousehold ? (
      <div role="radiogroup" aria-label={`Pessoal ou Casa: ${name}`} className="inline-flex w-fit rounded-full bg-card2 p-0.5">
        {(['personal', 'household'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={r.scope === s} onClick={() => update(i, { scope: s })}
            className={`min-h-10 rounded-full px-3 text-xs font-semibold ${r.scope === s ? 'bg-brand text-brand-ink' : 'text-muted'}`}>
            {s === 'personal' ? 'Pessoal' : 'Casa'}
          </button>
        ))}
      </div>
    ) : <span className="text-sm text-muted">{active ? 'Pessoal' : ''}</span>
    const ativos = people.filter((x) => !x.archived)
    const dequem = active && ativos.length > 0 && ((canHousehold && r.scope === 'personal') || (!isExisting && r.kind === 'settlement' && r.row.signedCents > 0)) ? (
      <select className={select} aria-label="De quem" value={r.personId ?? ''} onChange={(e) => update(i, { personId: e.target.value || null })}>
        <option value="">{r.kind === 'settlement' ? 'Acerto da casa' : 'Meu'}</option>
        {ativos.map((x) => <option key={x.id} value={x.id}>{r.kind === 'settlement' ? `Recebimento da ${x.name}` : `Da ${x.name}`}</option>)}
      </select>
    ) : null
    const tipo = !isExisting && r.include ? (
      <select className={select} aria-label="Tipo" value={r.kind} onChange={(e) => {
        const kind = e.target.value as ImportKind
        update(i, { kind, include: kind !== 'ignore', scope: kind === 'expense' || kind === 'refund' ? r.scope : 'personal', categoryId: null, personId: null })
      }}>
        {kinds.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
      </select>
    ) : null
    const olds = remember.has(i) ? oldOnes(r) : []
    const lembrar = active && key && (r.categoryId || r.personId || (!isExisting && source.type === 'account' && (r.kind === 'transfer' || r.kind === 'card_payment'))) && (
      <div className="flex w-full flex-col gap-2">
        <label className="flex min-h-11 items-center gap-2 text-xs text-muted">
          <input type="checkbox" className="size-4" checked={remember.has(i)} onChange={(e) => setRemember((old) => {
            const s = new Set(old)
            if (e.target.checked) s.add(i)
            else { s.delete(i); setPast((p) => { const x = new Map(p); x.delete(i); return x }) }
            return s
          })} />
          Fazer sempre assim para “{key}”
        </label>
        {olds.length > 0 && (
          <div className="flex flex-col gap-2 rounded-2xl bg-sky p-3 text-sm">
            <p><span className="font-semibold">“{name}” tem {plural(olds.length, 'lançamento antigo', 'lançamentos antigos')} em outra categoria.</span> Quer mudar os antigos também?</p>
            <div role="radiogroup" aria-label="Lançamentos antigos" className="flex flex-wrap gap-2">
              {([['future', 'Só daqui para frente'], ['past', `Mudar os antigos também (${olds.length})`]] as const).map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={(past.get(i) ?? 'future') === k}
                  onClick={() => setPast((p) => new Map(p).set(i, k))}
                  className={`min-h-11 rounded-full px-4 text-sm font-semibold ${(past.get(i) ?? 'future') === k ? 'bg-brand text-brand-ink' : 'bg-card text-ink'}`}>{label}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    )
    const desfazer = changed && r.stored && (
      <button type="button" className="min-h-11 px-2 text-xs font-semibold text-brand"
        onClick={() => r.stored && update(i, { categoryId: r.stored.categoryId, scope: r.stored.scope, personId: r.stored.personId })}>Desfazer</button>
    )
    const valor = <Money cents={r.row.signedCents} signed className={`num shrink-0 font-bold ${r.row.signedCents > 0 ? 'text-ok' : ''}`} />
    const desc = (
      <div className="min-w-0">
        <p className="break-words font-semibold">{name}</p>
        {name !== r.row.description && <p className="break-words text-xs text-muted">{r.row.description}</p>}
        <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted">{!wide && <span className="num">{dm(r.row.date)}</span>}{badges}</p>
        {(legenda || antes) && <p className="text-xs text-muted">{[legenda, antes ? `antes: ${antes}` : null].filter(Boolean).join(' · ')}</p>}
      </div>
    )
    const tone = changed ? 'warn' : isExisting ? 'muted' : 'ok'
    return (
      <li key={i} className={`px-4 py-3 ${faixa(tone)} ${changed ? 'bg-warn-bg/40' : !isExisting && !r.include ? 'bg-card2' : ''} ${err ? 'bg-bad-bg' : ''}`}>
        {wide ? (
          <>
            <div className={cols}>
              {marca}
              <span className="num text-sm font-semibold">{dm(r.row.date)}</span>
              {desc}
              <div className="flex min-w-0 flex-col gap-1.5">{tipo}{categoria}</div>
              <div className="flex min-w-0 flex-col gap-1.5">{escopo}{dequem}</div>
              <span className="text-right">{valor}</span>
            </div>
            {(lembrar || desfazer) && <div className="flex flex-wrap items-start gap-2 lg:pl-[5.5rem]">{lembrar}{desfazer}</div>}
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-start gap-3">
              <span className="pt-0.5">{marca}</span>
              {/* O valor desce para baixo do nome quando não cabe (letra grande): o nome nunca quebra letra por letra */}
              <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <div className="min-w-0 flex-1 basis-40">{desc}</div>
                <span className="ml-auto">{valor}</span>
              </div>
            </div>
            {active && (
              <div className="flex flex-wrap items-center gap-2 pl-8">
                <div className="min-w-0 flex-1 basis-40">{categoria}</div>
                {escopo}
                {dequem && <div className="min-w-0 basis-40">{dequem}</div>}
                {tipo && <div className="w-full">{tipo}</div>}
                {lembrar}{desfazer}
              </div>
            )}
          </div>
        )}
        {err && <p role="alert" className="mt-1 text-sm font-semibold text-bad">{err}</p>}
      </li>
    )
  }

  const saldo: ReactNode = !reconciliation || !ledger ? null : (
    <div className="flex flex-col gap-2">
      <Notice tone={reconciliation.diff === 0 ? 'ok' : 'warn'}>
        {reconciliation.diff === 0
          ? <>O saldo final do arquivo (<Money cents={reconciliation.bank} />) bate com o app depois da importação.</>
          : <>Saldo do banco em {formatDateBR(ledger.date)}: <Money cents={reconciliation.bank} /> · no app (com esta importação): <Money cents={reconciliation.app} />. Diferença de <Money cents={reconciliation.diff} signed />: pode faltar algum lançamento antigo ou o saldo inicial estar diferente.</>}
      </Notice>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="size-5" checked={useLedger} onChange={(e) => setUseLedger(e.target.checked)} />
        Usar o saldo do banco como saldo de referência da conta
      </label>
    </div>
  )

  const resumo = (
    <Panel id="resumo-importacao" title={wide ? 'Resumo da importação' : 'Resumo'} icon="chart">
      <Tiles>
        <Tile label="Vão entrar" tone="ok">{n}</Tile>
        <Tile label="Já no app">{summary.existing}</Tile>
        <Tile label="Dúvidas" tone={summary.open > 0 ? 'warn' : undefined}>{summary.doubts}</Tile>
        <Tile label="Alterações" tone={m > 0 ? 'warn' : undefined}>{m}</Tile>
        {wide && <Tile label="Saídas novas" tone="bad"><Money cents={summary.outCents} /></Tile>}
        {wide && <Tile label="Sem categoria" tone={noCategory > 0 ? 'warn' : undefined}>{noCategory}</Tile>}
      </Tiles>
      {!wide && saldo}
    </Panel>
  )

  const ultima = lastImport && (
    <Panel id="ultima-importacao" title={source.type === 'card' ? 'Última importação deste cartão' : 'Última importação desta conta'} icon="calendar">
      <p className="text-sm text-muted">
        {dm(lastImport.createdAt)} · {plural(lastImport.newCount, 'novo', 'novos')}{lastImport.periodEnd ? ` · até ${dm(lastImport.periodEnd)}` : ''}
      </p>
    </Panel>
  )

  const sobre = (parsed.card || fileLimit !== null || parsed.bank) && (
    <Panel id="sobre-arquivo" title="Sobre o arquivo" icon="info">
      {parsed.card && (
        <p className="text-sm">
          Fatura{parsed.card.last4 ? ` do cartão final ${parsed.card.last4}` : ''}, vence {formatDateBR(parsed.card.due)}.
          {' '}Parcelas de compras antigas aparecem na data em que são cobradas.
        </p>
      )}
      {!parsed.card && parsed.bank && <p className="text-sm text-muted">Arquivo do {parsed.bank}.</p>}
      {fileLimit !== null && (
        <div className="text-sm">
          {source.type === 'card' ? 'Limite total de crédito' : 'Limite da conta'} no arquivo: <Money cents={fileLimit} className="font-semibold" />
          {fileLimit === savedLimit ? ' (igual ao guardado).' : '.'}
          {fileLimit !== savedLimit && (
            <label className="mt-1 flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5" checked={useLimit} onChange={(e) => setUseLimit(e.target.checked)} />
              Guardar este limite {source.type === 'card' ? 'no cartão' : 'na conta'}
            </label>
          )}
        </div>
      )}
    </Panel>
  )

  const erros = (
    <>
      {error && <Notice tone="bad">{error}</Notice>}
      {plan.errors.length > 0 && <Notice tone="bad">Ajuste a(s) {plan.errors.length} linha(s) em vermelho, ou desmarque “Importar” nela(s), para poder importar.</Notice>}
    </>
  )
  const importar = (
    <Button className="w-full" onClick={() => void confirm()} disabled={run.isPending || (summary.open === 0 && plan.errors.length > 0)}>
      <span className="flex flex-col items-center leading-tight">{confirmLabel}{confirmSub && <span className="text-xs font-medium opacity-85">{confirmSub}</span>}</span>
    </Button>
  )
  const loteSheet = (
    <Sheet open={lote} onClose={() => setLote(false)} title="Ações em lote">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">Vale para os {fresh.length} Novos mostrados agora{needle ? ' (com a busca)' : ''}.</p>
        <label className="flex flex-col gap-1"><span className="text-sm font-medium">Mudar a categoria dos gastos</span>
          <select className={select} defaultValue="" onChange={(e) => { const v = e.target.value; if (v) bulk((r) => (r.kind === 'expense' || r.kind === 'refund') ? { categoryId: v } : null) }}>
            <option value="">Escolha…</option>
            <CategoryOptions categories={categories} kind="expense" />
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => bulk((r) => (r.kind === 'expense' || r.kind === 'refund' ? { scope: 'household' } : null))}>Marcar Casa</Button>
          <Button variant="secondary" onClick={() => bulk((r) => (r.kind === 'expense' || r.kind === 'refund' ? { scope: 'personal' } : null))}>Marcar Pessoal</Button>
          <Button variant="secondary" onClick={() => bulk(() => ({ include: false }))}>Não importar estes</Button>
          <Button variant="secondary" onClick={() => bulk((r) => ({ include: r.kind !== 'ignore' }))}>Importar estes</Button>
        </div>
      </div>
    </Sheet>
  )

  const secoes = <>{barra}{secDuvidas}{secNovos}{secJa}</>

  if (!wide) {
    return (
      <div className="flex min-w-0 flex-col gap-4 pb-24">
        {secoes}{resumo}{sobre}{erros}
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        <div className="fixed inset-x-0 bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-xl items-center gap-2 rounded-full bg-ink p-1.5 shadow-lg">
            <button type="button" onClick={() => setLote(true)} className="min-h-11 shrink-0 rounded-full bg-white/10 px-4 text-sm font-semibold text-paper">Ações em lote</button>
            <button type="button" onClick={() => void confirm()} disabled={run.isPending || (summary.open === 0 && plan.errors.length > 0)}
              className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-full bg-brand px-4 text-sm font-bold leading-tight text-brand-ink disabled:opacity-60">
              <span className="max-w-full truncate">{confirmLabel}</span>
              {confirmSub && <span className="max-w-full truncate text-xs font-medium opacity-85">{confirmSub}</span>}
            </button>
          </div>
        </div>
        {loteSheet}
      </div>
    )
  }
  return (
    <>
      <TwoCol
        main={secoes}
        side={<>{resumo}{ultima}{saldo && reconciliation && <Panel id="saldo-extrato" title="Saldo do extrato" icon="check">{saldo}</Panel>}{sobre}{erros}{importar}<Button variant="secondary" onClick={onCancel}>Cancelar</Button></>}
        sideLabel="Resumo e importar"
      />
      {loteSheet}
    </>
  )
}
