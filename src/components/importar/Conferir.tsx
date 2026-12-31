import { useMemo, useState, type ReactNode } from 'react'
import {
  useCategoryRules, useMarkRulesUsed, useRunImport, useSaveRule, useUpdateAccountReference, useUpdateLimit,
  type AccountRow, type CardRow, type Category, type toTx,
} from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { reviewSummary } from '../../domain/importScreen'
import { ruleUses } from '../../domain/ruleInsights'
import { currentBalance } from '../../domain/rules'
import { merchantKey } from '../../domain/suggest'
import { applyRules, suggestReceipt, type ImportKind } from '../../import/classify'
import { buildPlan, type ReviewRow, type Source } from '../../import/plan'
import type { ParseResult } from '../../import/types'
import { formatDateBR } from '../../lib/dates'
import { KIND_LABEL } from '../../lib/labels'
import { CategoryOptions } from '../CategorySelect'
import { Money } from '../Money'
import { useHideMobileNav } from '../layout/hideNav'
import { Sheet } from '../layout/Sheet'
import { TwoCol } from '../layout/TwoCol'
import { Badge, Panel, Tile, Tiles, panel } from '../plan/parts'
import { Button, Notice } from '../ui'
import { usePeople } from '../../data/people'
import { useAReceber } from '../casa/useAReceber'

export interface ImportDone {
  batchId: string; inserted: number; skipped: number; linked: number
  noCategory: number; household: number; descriptions: string[]
}

const ACCOUNT_KINDS: ImportKind[] = ['expense', 'income', 'refund', 'transfer', 'card_payment', 'settlement', 'ignore']
const CARD_KINDS: ImportKind[] = ['expense', 'refund', 'card_payment', 'ignore']
const kindLabel = (k: ImportKind) => (k === 'ignore' ? 'Ignorar' : KIND_LABEL[k])
const select = 'min-h-11 w-full min-w-0 rounded-xl border border-line bg-card px-3 text-sm text-ink'
const hasCategory = (k: ImportKind) => k === 'expense' || k === 'income' || k === 'refund'

type Filter = 'all' | 'new' | 'similar' | 'nocat'

/** Passo 3: tudo o que vai entrar, o que já existia, o que parece repetido e o que ficou sem categoria. */
export function Conferir({ parsed, initialRows, source, account, accounts, cards, categories, stored, onCancel, onDone, wide }: {
  parsed: ParseResult
  initialRows: ReviewRow[]
  source: Source
  account: AccountRow | null
  accounts: AccountRow[]
  cards: CardRow[]
  categories: Category[]
  stored: ReturnType<typeof toTx>[]
  onCancel: () => void
  onDone: (r: ImportDone) => void
  wide: boolean
}) {
  const run = useRunImport()
  const markUsed = useMarkRulesUsed()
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
  const [filter, setFilter] = useState<Filter>('all')
  const [lote, setLote] = useState(false)
  const [useLedger, setUseLedger] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // No celular a barra "Ações em lote / Importar" fica no lugar da barra de baixo
  useHideMobileNav(!wide)

  const ruleList = useMemo(() => (rules.data ?? []).map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope, kind: r.kind, personId: r.person_id, renameTo: r.rename_to })), [rules.data])
  const plan = useMemo(() => buildPlan(rows, source), [rows, source])
  const noCategory = plan.inserts.filter((i) => i.needs_review).length
  const summary = reviewSummary(rows, { inserts: plan.inserts.length, links: plan.links.length, noCategory })
  const kinds = source.type === 'card' ? CARD_KINDS : ACCOUNT_KINDS
  const isNoCat = (r: ReviewRow) => r.include && r.action === 'insert' && r.categoryId === null && hasCategory(r.kind)
  const counts: Record<Filter, number> = {
    all: rows.length,
    new: rows.filter((r) => r.status.kind === 'new').length,
    similar: summary.similar,
    nocat: rows.filter(isNoCat).length,
  }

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
      if (propagate && patch.categoryId !== undefined) {
        // Mesma categoria para as outras linhas da mesma loja que você ainda não mexeu
        const key = merchantKey(cur.row.description)
        next.forEach((r, i) => {
          if (i !== index && !touched.has(i) && key && merchantKey(r.row.description) === key && r.kind === cur.kind) next[i] = { ...r, categoryId: patch.categoryId ?? null }
        })
      }
      return next
    })
  }

  const visible = rows.map((r, i) => ({ r, i })).filter(({ r }) => filter === 'all' || (filter === 'new' && r.status.kind === 'new')
    || (filter === 'similar' && r.status.kind === 'match') || (filter === 'nocat' && isNoCat(r)))
  const errorLines = new Map(plan.errors.map((e) => [e.line, e.message]))

  /** Ações em lote valem para as linhas mostradas agora (o filtro escolhido). */
  function bulk(patch: (r: ReviewRow) => Partial<ReviewRow> | null) {
    const ids = new Set(visible.map((v) => v.i))
    setRows((old) => old.map((r, i) => { const p = ids.has(i) ? patch(r) : null; return p ? { ...r, ...p } : r }))
    setTouched((old) => new Set([...old, ...ids]))
    setLote(false)
  }

  async function confirm() {
    setError(null)
    if (plan.errors.length > 0) return setError(`Corrija ${plan.errors.length} linha(s) marcada(s) antes de importar.`)
    if (plan.inserts.length === 0 && plan.links.length === 0) return setError('Nada para importar: tudo já existe ou foi marcado para ignorar.')
    const dates = parsed.rows.map((r) => r.date).sort()
    try {
      const result = await run.mutateAsync({
        batch: {
          account_id: source.type === 'account' ? source.id : null, card_id: source.type === 'card' ? source.id : null,
          format: parsed.format, bank: parsed.bank?.slice(0, 40) ?? null,
          period_start: dates[0] ?? null, period_end: dates[dates.length - 1] ?? null,
        },
        inserts: plan.inserts,
        links: plan.links,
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
  const confirmLabel = run.isPending ? 'Salvando…'
    : n === 0 && plan.links.length > 0 ? `Conferir ${plan.links.length}`
      : `Importar ${n} ${n === 1 ? 'lançamento' : 'lançamentos'}${plan.links.length ? ` e conferir ${plan.links.length}` : ''}`

  const filtros = (
    <div role="radiogroup" aria-label="Mostrar" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:w-fit md:flex-wrap md:rounded-3xl md:bg-card md:p-1 md:shadow-[var(--shadow-soft)]">
      {([['all', 'Todos'], ['new', 'Novos'], ['similar', 'Parecem repetidos'], ['nocat', 'Sem categoria']] as const).map(([f, label]) => (
        <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => setFilter(f)}
          className={`min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold ${filter === f ? 'bg-brand text-brand-ink' : 'bg-card text-muted md:bg-transparent'}`}>
          {label} <span className="num">{counts[f]}</span>
        </button>
      ))}
    </div>
  )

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
        <Tile label="Vão entrar" tone="ok">{summary.entering}</Tile>
        <Tile label="Já existiam">{summary.existing}</Tile>
        {wide && <Tile label="Parecem repetidos" tone={summary.similar > 0 ? 'warn' : undefined}>{summary.similar}</Tile>}
        {wide && <Tile label="Sem categoria" tone={summary.noCategory > 0 ? 'warn' : undefined}>{summary.noCategory}</Tile>}
        {wide && <Tile label="Saídas" tone="bad"><Money cents={summary.outCents} /></Tile>}
        {wide && <Tile label="Entradas" tone="ok"><Money cents={summary.inCents} /></Tile>}
      </Tiles>
      {!wide && saldo}
    </Panel>
  )


  const sobre = (parsed.card || fileLimit !== null || parsed.bank) && (
    <Panel id="sobre-arquivo" title="Sobre o arquivo" icon="info">
      {parsed.card && (
        <p className="text-sm">
          Fatura{parsed.card.last4 ? ` do cartão final ${parsed.card.last4}` : ''}, vence {formatDateBR(parsed.card.due)}.
          {parsed.card.statedTotalCents !== null && <> Total da fatura: <Money cents={parsed.card.statedTotalCents} className="font-semibold" />.</>}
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

  const avisos = (
    <>
      {parsed.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
      {parsed.unreadable.length > 0 && (
        <Notice tone="warn">
          <p className="font-medium">{parsed.unreadable.length} linha(s) não puderam ser lidas e NÃO serão importadas:</p>
          <ul className="mt-1 list-disc pl-5">
            {parsed.unreadable.slice(0, 20).map((u) => <li key={u.line}>Linha {u.line}: {u.reason} — <span className="break-all text-muted">{u.raw}</span></li>)}
          </ul>
          <p className="mt-1">Se forem importantes, lance à mão.</p>
        </Notice>
      )}
    </>
  )

  const cols = 'lg:grid lg:grid-cols-[1.75rem_3rem_minmax(0,1fr)_minmax(0,1.15fr)_8.25rem_6.75rem] lg:items-center lg:gap-3'
  const lista = (
    <section aria-label="Lançamentos do arquivo" className={`${panel} p-0 md:p-0`}>
      {wide && (
        <div aria-hidden="true" className={`${cols} rounded-t-3xl border-b border-line bg-card2 px-4 py-2.5 text-xs font-semibold text-muted`}>
          <span>✓</span><span>Data</span><span>Descrição</span><span>Categoria e tipo</span><span>Pessoal/Casa</span><span className="text-right">Valor</span>
        </div>
      )}
      {visible.length === 0 ? <p className="p-4 text-sm text-muted">Nenhum lançamento com este filtro.</p> : (
        <ul className="flex flex-col divide-y divide-line">
          {visible.map(({ r, i }) => linha(r, i))}
        </ul>
      )}
    </section>
  )

  function linha(r: ReviewRow, i: number) {
    const err = errorLines.get(r.row.line)
    const active = r.include && r.action === 'insert'
    const canHousehold = r.kind === 'expense' || r.kind === 'refund'
    const key = merchantKey(r.row.description)
    const rule = r.categoryId ? applyRules(r.row.description, ruleList) : null
    const badges = (
      <>
        {r.status.kind === 'new' && r.include && <Badge tone="ok">Novo</Badge>}
        {r.status.kind === 'match' && <Badge tone="warn">Parece repetido</Badge>}
        {r.status.kind === 'duplicate' && <Badge tone="muted">Já existe</Badge>}
        {isNoCat(r) && <Badge tone="warn">Sem categoria</Badge>}
        {r.installment && <Badge tone="muted">Parcela {r.installment.number} de {r.installment.total}</Badge>}
      </>
    )
    const nota = r.status.kind === 'match' ? `igual a “${r.status.description}” de ${formatDateBR(r.status.date)}`
      : r.status.kind === 'duplicate' ? `já importado${r.status.reason === 'other_side' ? ' pela outra conta' : r.status.reason === 'other_file' ? ' (outro arquivo)' : ''}`
        : rule && rule.categoryId === r.categoryId ? `regra “${rule.pattern.toUpperCase()}” aplicada`
          : r.installment && r.installment.number < r.installment.total ? 'próximas parcelas nas faturas seguintes' : null
    const incluir = (
      <input type="checkbox" className="size-5 shrink-0" checked={r.include} aria-label={`Importar ${r.row.description}`}
        onChange={(e) => update(i, { include: e.target.checked })} />
    )
    const categoria = !active ? <span className="text-sm text-muted">—</span>
      : hasCategory(r.kind) ? (
        <select className={`${select} ${r.categoryId === null ? 'border-warn bg-warn-bg font-semibold text-warn' : ''}`} aria-label="Categoria" value={r.categoryId ?? ''}
          onChange={(e) => update(i, { categoryId: e.target.value || null }, true)}>
          <option value="">Escolha…</option>
          <CategoryOptions categories={categories} kind={r.kind === 'income' ? 'income' : 'expense'} keep={r.categoryId} />
        </select>
      ) : r.kind === 'transfer' ? (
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
      <div role="radiogroup" aria-label="Pessoal ou Casa" className="inline-flex w-fit rounded-full bg-card2 p-0.5">
        {(['personal', 'household'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={r.scope === s} onClick={() => update(i, { scope: s })}
            className={`min-h-10 rounded-full px-3 text-xs font-semibold ${r.scope === s ? 'bg-brand text-brand-ink' : 'text-muted'}`}>
            {s === 'personal' ? 'Pessoal' : 'Casa'}
          </button>
        ))}
      </div>
    ) : <span className="text-sm text-muted">{active ? 'Pessoal' : ''}</span>
    const ativos = people.filter((x) => !x.archived)
    const dequem = active && ativos.length > 0 && ((canHousehold && r.scope === 'personal') || (r.kind === 'settlement' && r.row.signedCents > 0)) ? (
      <select className={select} aria-label="De quem" value={r.personId ?? ''} onChange={(e) => update(i, { personId: e.target.value || null })}>
        <option value="">{r.kind === 'settlement' ? 'Acerto da casa' : 'Meu'}</option>
        {ativos.map((x) => <option key={x.id} value={x.id}>{r.kind === 'settlement' ? `Recebimento da ${x.name}` : `Da ${x.name}`}</option>)}
      </select>
    ) : null
    const sugerida = active && source.type === 'account' && r.kind === 'income' ? suggestReceipt(r.row, openByPerson) : null
    const pessoaSugerida = sugerida ? people.find((x) => x.id === sugerida) : undefined
    const acerto = pessoaSugerida && (
      <p className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f1e9fc] px-3 py-1.5 text-xs font-semibold text-[#5a2fa8] dark:bg-[#2a2148] dark:text-[#c4b5fd]">
        Parece o acerto da {pessoaSugerida.name}
        <button type="button" className="min-h-9 rounded-full bg-white/70 px-3 text-ink dark:bg-white/15 dark:text-white"
          onClick={() => update(i, { kind: 'settlement', personId: pessoaSugerida.id, categoryId: null, scope: 'personal' })}>É o acerto</button>
      </p>
    )
    const fazer = r.status.kind === 'match' && r.include ? (
      <select className={select} aria-label="O que fazer" value={r.action} onChange={(e) => update(i, { action: e.target.value as ReviewRow['action'] })}>
        <option value="link">Só conferir (é o mesmo)</option>
        <option value="insert">Criar novo (é outro)</option>
      </select>
    ) : r.include ? (
      <select className={select} aria-label="Tipo" value={r.kind} onChange={(e) => {
        const kind = e.target.value as ImportKind
        update(i, { kind, include: kind !== 'ignore', scope: kind === 'expense' || kind === 'refund' ? r.scope : 'personal', categoryId: null, personId: null })
      }}>
        {kinds.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
      </select>
    ) : null
    const lembrar = active && key && (r.categoryId || r.personId || (source.type === 'account' && (r.kind === 'transfer' || r.kind === 'card_payment'))) && (
      <label className="flex min-h-11 items-center gap-2 text-xs text-muted">
        <input type="checkbox" className="size-4" checked={remember.has(i)} onChange={(e) => setRemember((old) => {
          const s = new Set(old)
          if (e.target.checked) s.add(i)
          else s.delete(i)
          return s
        })} />
        Fazer sempre assim para “{key}”
      </label>
    )
    const valor = <Money cents={r.row.signedCents} signed className={`num shrink-0 font-bold ${r.row.signedCents > 0 ? 'text-ok' : ''}`} />
    const desc = (
      <div className="min-w-0">
        <p className="break-words font-semibold">{r.row.description}{wide && <> {badges}</>}</p>
        {nota && <p className="text-xs text-muted">{nota}</p>}
      </div>
    )
    return (
      <li key={i} className={`px-4 py-3 ${r.include ? '' : 'bg-card2'} ${err ? 'bg-bad-bg' : ''}`}>
        {wide ? (
          <>
            <div className={cols}>
              {incluir}
              <span className="num text-sm font-semibold">{formatDateBR(r.row.date).slice(0, 5)}</span>
              {desc}
              <div className="flex min-w-0 flex-col gap-1.5">{fazer}{categoria}{acerto}</div>
              <div className="flex min-w-0 flex-col gap-1.5">{escopo}{dequem}</div>
              <span className="text-right">{valor}</span>
            </div>
            {lembrar && <div className="lg:pl-[5.5rem]">{lembrar}</div>}
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-start gap-3">
              <span className="pt-0.5">{incluir}</span>
              <div className="min-w-0 flex-1">
                {desc}
                <p className="flex flex-wrap items-center gap-1 text-xs text-muted"><span className="num">{formatDateBR(r.row.date).slice(0, 5)}</span>{badges}</p>
              </div>
              {valor}
            </div>
            {r.include && (
              <div className="flex flex-wrap items-center gap-2 pl-8">
                <div className="min-w-0 flex-1 basis-40">{categoria}</div>
                {escopo}
                {dequem && <div className="min-w-0 basis-40">{dequem}</div>}
                {acerto && <div className="w-full">{acerto}</div>}
                {fazer && <div className="w-full">{fazer}</div>}
                {lembrar}
              </div>
            )}
          </div>
        )}
        {err && <p role="alert" className="mt-1 text-sm font-semibold text-bad">{err}</p>}
      </li>
    )
  }

  const erros = (
    <>
      {error && <Notice tone="bad">{error}</Notice>}
      {plan.errors.length > 0 && <Notice tone="bad">Ajuste a(s) {plan.errors.length} linha(s) em vermelho, ou desmarque “Importar” nela(s), para poder importar.</Notice>}
    </>
  )
  const importar = <Button className="w-full" onClick={() => void confirm()} disabled={run.isPending || plan.errors.length > 0}>{confirmLabel}</Button>
  const loteBtn = <Button variant="secondary" onClick={() => setLote(true)}>Ações em lote</Button>
  const loteSheet = (
    <Sheet open={lote} onClose={() => setLote(false)} title="Ações em lote">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">Vale para os {visible.length} lançamentos mostrados agora{filter !== 'all' ? ' (com o filtro escolhido)' : ''}.</p>
        <label className="flex flex-col gap-1"><span className="text-sm font-medium">Mudar a categoria dos gastos mostrados</span>
          <select className={select} defaultValue="" onChange={(e) => { const v = e.target.value; if (v) bulk((r) => (r.kind === 'expense' || r.kind === 'refund') && r.action === 'insert' ? { categoryId: v } : null) }}>
            <option value="">Escolha…</option>
            <CategoryOptions categories={categories} kind="expense" />
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => bulk((r) => (r.kind === 'expense' || r.kind === 'refund' ? { scope: 'household' } : null))}>Marcar Casa</Button>
          <Button variant="secondary" onClick={() => bulk((r) => (r.kind === 'expense' || r.kind === 'refund' ? { scope: 'personal' } : null))}>Marcar Pessoal</Button>
          <Button variant="secondary" onClick={() => bulk(() => ({ include: false }))}>Não importar estes</Button>
          <Button variant="secondary" onClick={() => bulk((r) => (r.status.kind === 'duplicate' ? null : { include: true }))}>Importar estes</Button>
        </div>
      </div>
    </Sheet>
  )

  if (!wide) {
    return (
      <div className="flex min-w-0 flex-col gap-4 pb-20">
        {resumo}{avisos}{sobre}{filtros}{lista}{erros}
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
        <div className="fixed inset-x-0 bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-xl items-center gap-2 rounded-full bg-ink p-1.5 shadow-lg">
            <button type="button" onClick={() => setLote(true)} className="min-h-11 shrink-0 rounded-full bg-white/10 px-4 text-sm font-semibold text-paper">Ações em lote</button>
            <button type="button" onClick={() => void confirm()} disabled={run.isPending || plan.errors.length > 0}
              className="min-h-11 min-w-0 flex-1 truncate rounded-full bg-brand px-4 text-sm font-bold text-brand-ink disabled:opacity-60">{confirmLabel}</button>
          </div>
        </div>
        {loteSheet}
      </div>
    )
  }
  return (
    <>
      <TwoCol
        main={<><div className="flex flex-wrap items-center justify-between gap-2">{filtros}{loteBtn}</div>{avisos}{lista}</>}
        side={<>{resumo}{saldo && reconciliation && <Panel id="saldo-extrato" title="Saldo do extrato" icon="check">{saldo}</Panel>}{sobre}{erros}{importar}<Button variant="secondary" onClick={onCancel}>Cancelar</Button></>}
        sideLabel="Resumo e importar"
      />
      {loteSheet}
    </>
  )
}
