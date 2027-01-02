import { accountEffect, cardEffect } from '../domain/rules'
import { autoCategory } from './autoCategory'
import type { CatLite } from '../domain/categoryTree'
import { suggestFromHistory } from '../domain/suggest'
import type { Scope, Tx } from '../domain/types'
import { applyRules, guessKind, kindWithRule, type CategoryRule, type ImportKind } from './classify'
import type { ExistingTx, RowStatus } from './dedupe'
import { sectionOf, type DoubtKind, type Section } from '../domain/importSections'
import { detectInstallment } from './installments'
import type { ParsedRow } from './types'

export type Source = { type: 'account'; id: string } | { type: 'card'; id: string }

export const sourceKey = (s: Source) => `${s.type}:${s.id}`

export interface ReviewRow {
  row: ParsedRow
  fingerprint: string
  status: RowStatus
  include: boolean
  /** 'link': é o mesmo lançamento manual já existente; só marca como conferido */
  action: 'insert' | 'link'
  kind: ImportKind
  categoryId: string | null
  scope: Scope
  installment: { number: number; total: number } | null
  /** Conta de destino (transferência) ou cartão (pagamento de fatura) */
  counterpartId: string | null
  /** "A receber": pessoa do gasto/estorno pessoal ou do recebimento (settlement) */
  personId: string | null
  /** Nome escolhido na regra ("mostrar com este nome"); nulo = a descrição do arquivo */
  renameTo?: string | null
  /** Seção do Conferir (Dúvidas, Novos, Já no app) e o caso da dúvida */
  section?: Section
  doubt?: DoubtKind | null
  /** Resposta da dúvida: 'a' = botão em destaque, 'b' = o outro, 'c' = "É outra compra" (só valor mudou), 'later' = decidir depois */
  decision?: Decision | null
  /** Dúvida de estorno: a compra estornada */
  refundOf?: ExistingInfo | null
  /** Já no app: como o lançamento está hoje (para saber o que a pessoa mudou) */
  stored?: ExistingInfo | null
  /** De onde veio a categoria sugerida (legenda embaixo do campo) */
  categorySource?: { kind: 'rule'; pattern: string } | { kind: 'history' } | { kind: 'auto' } | null
}

export type Decision = 'a' | 'b' | 'c' | 'later'

/** O que a tela precisa saber de um lançamento que já existe */
export interface ExistingInfo {
  id: string
  categoryId: string | null
  scope: Scope
  personId: string | null
  personCents: number | null
  description: string
  date: string
}

/** Lançamentos já gravados vistos pelo ponto de vista da origem (valor com sinal). */
export type StoredTx = Tx & { fingerprint: string | null; externalId: string | null; importBatchId: string | null }

/**
 * @param batchSource origem (sourceKey) de cada lote de importação, para saber se uma
 *        transferência veio do extrato de OUTRA conta.
 */
export function existingForSource(txs: StoredTx[], source: Source, batchSource: Map<string, string>): ExistingTx[] {
  const out: ExistingTx[] = []
  for (const t of txs) {
    const signed = source.type === 'account' ? accountEffect(t, source.id) : -cardEffect(t, source.id)
    if (signed === 0) continue
    // Veio de outra origem: de um lote de outra conta/cartão, ou um manual já conferido pelo outro lado.
    const fromOther = isOtherSide(t, source) && (t.importBatchId !== null
      ? batchSource.get(t.importBatchId) !== sourceKey(source)
      : t.fingerprint !== null && t.kind === 'card_payment')
    out.push({
      id: t.id, date: t.date, amountCents: t.amountCents, signedCents: signed, description: t.description,
      fingerprint: t.fingerprint, externalId: t.externalId, importBatchId: t.importBatchId,
      installmentNumber: t.installmentNumber, installmentTotal: t.installmentTotal,
      otherSide: fromOther,
    })
  }
  return out
}

function isOtherSide(t: Tx, source: Source): boolean {
  // Cartão: pagamento da fatura já trazido pelo extrato da conta. Conta: transferência trazida pela outra
  // conta, ou pagamento de fatura já trazido pela fatura do cartão.
  return source.type === 'card' ? t.kind === 'card_payment' : t.kind === 'transfer' || t.kind === 'card_payment'
}

export function buildReviewRows(input: {
  rows: ParsedRow[]
  fingerprints: string[]
  statuses: RowStatus[]
  source: Source
  rules: CategoryRule[]
  history: Tx[]
  /** Cartões cuja conta de pagamento é a origem (para sugerir no pagamento de fatura) */
  cardsPaidFromSource: string[]
  /** Categorias da casa, para a sugestão automática por palavras comuns */
  categories?: readonly CatLite[]
  /** Origem cartão: conta que paga o cartão (o pagamento lido na fatura sai dela) */
  cardPaymentAccountId?: string | null
  /** Origem conta: valor em aberto de cada fatura, para saber qual cartão foi pago */
  openInvoices?: readonly { cardId: string; amountCents: number }[]
  /** Lançamentos que já existem, por id (Já no app e dúvidas) */
  existingById?: ReadonlyMap<string, ExistingInfo>
  /** Por linha: compra de que parece ser o estorno */
  refunds?: readonly (ExistingInfo | null)[]
  /** Por linha: parece o acerto de uma pessoa */
  personHints?: readonly boolean[]
}): ReviewRow[] {
  const { rows, fingerprints, statuses, source, rules, history } = input
  return rows.map((row, i) => {
    const status = statuses[i] ?? { kind: 'new' }
    const rule = applyRules(row.description, rules)
    const guessed = kindWithRule(guessKind(row, source.type, { cardPaysFrom: Boolean(input.cardPaymentAccountId) }), rule, row, source.type)
    // Dinheiro que entrou com categoria de GASTO (regra ou o que a pessoa escolheu antes) é reembolso de uma compra:
    // desconta do gasto em vez de contar como receita
    const expenseCat = (id: string | null | undefined) => !!id && (input.categories ?? []).some((c) => c.id === id && c.kind === 'expense')
    const kind = guessed === 'income' && (expenseCat(rule?.categoryId) || expenseCat(suggestFromHistory(history, row.description, 'income').categoryId))
      ? 'refund' : guessed
    const txKind = kind === 'ignore' ? 'expense' : kind
    const sug = kind === 'refund' && guessed === 'income' ? suggestFromHistory(history, row.description, 'income') : suggestFromHistory(history, row.description, txKind)
    const canHousehold = kind === 'expense' || kind === 'refund'
    // Ordem: regra "fazer sempre assim" > o que a pessoa já escolheu antes > palavra comum > nada
    const auto = kind === 'expense' || kind === 'refund' ? autoCategory(row.description, input.categories ?? [])
      : kind === 'income' ? autoCategory(row.description, input.categories ?? [], 'income') : null
    const categoryId = kind === 'expense' || kind === 'income' || kind === 'refund' ? (rule?.categoryId ?? sug.categoryId ?? auto) : null
    const categorySource: ReviewRow['categorySource'] = categoryId === null ? null
      : rule?.categoryId === categoryId ? { kind: 'rule', pattern: rule.pattern }
        : sug.categoryId === categoryId ? { kind: 'history' } : { kind: 'auto' }
    const scope: Scope = canHousehold ? (rule?.scope ?? sug.scope ?? 'personal') : 'personal'
    // Regra de recebimento só vale para o Pix que entrou; regra de gasto, só para gasto/estorno pessoal
    const personId = !rule?.personId ? null
      : rule.kind === 'settlement' ? (kind === 'settlement' ? rule.personId : null)
        : canHousehold && scope === 'personal' ? rule.personId : null
    const refundOf = input.refunds?.[i] ?? null
    const { section, doubt } = sectionOf(status, refundOf?.id ?? null, input.personHints?.[i] ?? false)
    const storedId = status.kind === 'duplicate' || status.kind === 'changed' || status.kind === 'match' ? status.txId : null
    const stored = storedId ? input.existingById?.get(storedId) ?? null : null
    const base: ReviewRow = {
      row,
      fingerprint: fingerprints[i] ?? '',
      status,
      // Só os Novos vêm marcados; Já no app nunca entra de novo; dúvida entra só com a resposta
      include: section === 'new' && kind !== 'ignore',
      action: status.kind === 'match' ? 'link' : 'insert',
      kind,
      categoryId,
      scope,
      installment: row.installment ?? detectInstallment(row.description),
      counterpartId: kind === 'card_payment' ? paymentCounterpart(input, Math.abs(row.signedCents)) : null,
      personId,
      renameTo: rule?.renameTo?.trim() || null,
      section, doubt, decision: null, refundOf, stored, categorySource,
    }
    // Já no app: mostra como está hoje (a pessoa muda só se quiser)
    if (section === 'existing' && stored) {
      return { ...base, categoryId: stored.categoryId ?? base.categoryId, scope: stored.scope, personId: stored.personId, categorySource: stored.categoryId ? null : categorySource }
    }
    return base
  })
}

function paymentCounterpart(input: { source: Source; cardsPaidFromSource: string[]; cardPaymentAccountId?: string | null; openInvoices?: readonly { cardId: string; amountCents: number }[] }, amount: number): string | null {
  if (input.source.type === 'card') return input.cardPaymentAccountId ?? null
  if (input.cardsPaidFromSource.length === 1) return input.cardsPaidFromSource[0] ?? null
  const pool = input.cardsPaidFromSource.length > 0 ? new Set(input.cardsPaidFromSource) : null
  const same = [...new Set((input.openInvoices ?? []).filter((i) => i.amountCents === amount && (!pool || pool.has(i.cardId))).map((i) => i.cardId))]
  return same.length === 1 ? (same[0] ?? null) : null
}

export interface PlannedInsert {
  kind: Exclude<ImportKind, 'ignore'>
  scope: Scope
  date: string
  amount_cents: number
  account_id: string | null
  card_id: string | null
  transfer_account_id: string | null
  direction: 'in' | 'out' | null
  category_id: string | null
  description: string
  original_description: string | null
  notes: null
  installment_number: number | null
  installment_total: number | null
  outside_average: boolean
  fingerprint: string
  external_id: string | null
  needs_review: boolean
  /** Vencimento da fatura (só lançamento de cartão) */
  invoice_due: string | null
  /** "A receber" */
  person_id: string | null
  person_cents: null
}

/** Mudança num lançamento que já existe (o "antes" é lido do banco na hora de gravar, para o Desfazer) */
export interface TxPatch { id: string; set: Record<string, string | number | boolean | null> }

export interface PlanCounts { new: number; existing: number; changed: number; doubts: number; pending: number }

export interface BuiltPlan {
  inserts: PlannedInsert[]
  updates: TxPatch[]
  deletes: string[]
  errors: { line: number; message: string }[]
  counts: PlanCounts
}

const spendKind = (k: ImportKind) => k === 'expense' || k === 'refund'

/**
 * Lançamento MANUAL reconhecido no arquivo: o arquivo manda no dinheiro (data, valor, parcela, fatura, nome oficial);
 * fica o da pessoa (nome, categoria — se vazia, a sugerida —, Pessoal/Casa, De quem, detalhamento).
 * Nunca recebe o lote (o lote apaga em cascata: desfazer apagaria o lançamento da pessoa).
 */
export function linkPatch(r: ReviewRow, source: Source, stored: ExistingInfo | null): TxPatch {
  if (r.status.kind !== 'match') throw new Error('linkPatch só para lançamento manual reconhecido')
  const categoryId = stored?.categoryId ?? r.categoryId
  const set: TxPatch['set'] = {
    date: r.row.date,
    amount_cents: Math.abs(r.row.signedCents),
    original_description: r.row.original.slice(0, 300) || null,
    fingerprint: r.fingerprint,
    external_id: r.row.externalId,
    category_id: categoryId,
    needs_review: categoryId === null,
  }
  if (r.installment) { set.installment_number = r.installment.number; set.installment_total = r.installment.total }
  if (source.type === 'card') set.invoice_due = r.row.invoiceDue ?? null
  return { id: r.status.txId, set }
}

/** O que a pessoa mudou num lançamento Já no app (categoria, Pessoal/Casa, De quem). Vazio = nada. */
export function editPatch(r: ReviewRow): TxPatch['set'] {
  const s = r.stored
  if (!s) return {}
  const set: TxPatch['set'] = {}
  if (r.categoryId !== s.categoryId && r.categoryId !== null) { set.category_id = r.categoryId; set.needs_review = false }
  if (spendKind(r.kind) && r.scope !== s.scope) set.scope = r.scope
  const person = spendKind(r.kind) && r.scope === 'personal' ? r.personId : null
  if (person !== s.personId) { set.person_id = person; if (person === null) set.person_cents = null }
  // Casa não tem pessoa
  if (set.scope === 'household' && s.personId !== null) { set.person_id = null; set.person_cents = null }
  return set
}

/** Transforma a revisão em lançamentos. Linhas com problema viram erro explicado, nunca somem. */
export function buildPlan(review: ReviewRow[], source: Source, missing: readonly { id: string; decision: Decision | null }[] = []): BuiltPlan {
  const inserts: PlannedInsert[] = []
  const updates: TxPatch[] = []
  const errors: BuiltPlan['errors'] = []
  const counts: PlanCounts = { new: 0, existing: 0, changed: 0, doubts: 0, pending: 0 }
  const patch = (id: string, set: TxPatch['set']) => { if (Object.keys(set).length > 0) updates.push({ id, set }) }
  for (const raw of review) {
    let r = raw
    const section = r.section ?? (r.status.kind === 'duplicate' ? 'existing' : r.status.kind === 'match' ? 'doubt' : 'new')
    if (section === 'existing') {
      counts.existing++
      // Mesma parcela lançada à mão: liga sozinho; e o que a pessoa mudou nos que já estavam no app
      if (r.status.kind === 'match') patch(r.status.txId, { ...linkPatch(r, source, r.stored ?? null).set, ...editPatch(r) })
      else if (r.status.kind === 'duplicate' && r.status.txId) patch(r.status.txId, editPatch(r))
      continue
    }
    if (section === 'doubt') {
      counts.doubts++
      const d = r.decision ?? null
      if (d === null || d === 'later') { counts.pending++; continue }
      if (r.status.kind === 'changed') {
        if (d === 'a') { patch(r.status.txId, { amount_cents: Math.abs(r.row.signedCents) }); continue }
        if (d === 'b') continue
      } else if ((r.doubt === 'manual' || r.doubt === 'total') && r.status.kind === 'match' && d === 'a') {
        patch(r.status.txId, linkPatch(r, source, r.stored ?? null).set)
        continue
      } else if (r.doubt === 'refund' && d === 'a' && r.refundOf) {
        r = { ...r, kind: 'refund', categoryId: r.refundOf.categoryId, scope: r.refundOf.scope, personId: null }
      } else if (r.doubt === 'person' && d === 'a') {
        r = { ...r, kind: 'settlement' }
      } else if (r.doubt === 'person' && d === 'b') {
        r = { ...r, personId: null }
      }
      // b (ou 'c' em valor mudou): entra como novo
      r = { ...r, include: r.kind !== 'ignore', action: 'insert' }
    }
    if (!r.include || r.kind === 'ignore') continue
    const signed = r.row.signedCents
    const amount = Math.abs(signed)
    const original = r.row.original.slice(0, 300) || null
    const before = inserts.length
    const base = {
      kind: r.kind, scope: (r.kind === 'expense' || r.kind === 'refund') ? r.scope : 'personal' as Scope,
      date: r.row.date, amount_cents: amount, account_id: null as string | null, card_id: null as string | null,
      transfer_account_id: null as string | null, direction: null as 'in' | 'out' | null,
      category_id: r.kind === 'expense' || r.kind === 'income' || r.kind === 'refund' ? r.categoryId : null,
      description: (r.renameTo || r.row.description.trim() || 'Sem descrição').slice(0, 120),
      original_description: original, notes: null,
      installment_number: r.installment?.number ?? null, installment_total: r.installment?.total ?? null,
      outside_average: false, fingerprint: r.fingerprint, external_id: r.row.externalId,
      needs_review: false,
      invoice_due: null as string | null,
      person_id: (r.kind === 'expense' || r.kind === 'refund') && r.scope === 'personal' ? r.personId
        : r.kind === 'settlement' && signed > 0 ? r.personId : null,
      person_cents: null,
    }
    base.needs_review = base.category_id === null && (r.kind === 'expense' || r.kind === 'income' || r.kind === 'refund')
    if (source.type === 'card') {
      const invoice_due = r.row.invoiceDue ?? null
      if (r.kind === 'card_payment') {
        if (!r.counterpartId) errors.push({ line: r.row.line, message: 'Escolha a conta que pagou a fatura.' })
        else inserts.push({ ...base, account_id: r.counterpartId, card_id: source.id, invoice_due })
        continue
      }
      if (r.kind !== 'expense' && r.kind !== 'refund') {
        errors.push({ line: r.row.line, message: 'Na fatura do cartão, use Gasto, Reembolso, Pagamento da fatura ou Ignorar.' })
        continue
      }
      inserts.push({ ...base, card_id: source.id, invoice_due })
      continue
    }
    switch (r.kind) {
      case 'expense': case 'income': case 'refund':
        inserts.push({ ...base, account_id: source.id }); break
      case 'settlement':
        inserts.push({ ...base, account_id: source.id, direction: signed > 0 ? 'in' : 'out' }); break
      case 'card_payment':
        if (!r.counterpartId) { errors.push({ line: r.row.line, message: 'Escolha qual cartão foi pago.' }); break }
        inserts.push({ ...base, account_id: source.id, card_id: r.counterpartId }); break
      case 'transfer':
        if (!r.counterpartId || r.counterpartId === source.id) { errors.push({ line: r.row.line, message: 'Escolha a outra conta da transferência.' }); break }
        inserts.push(signed < 0
          ? { ...base, account_id: source.id, transfer_account_id: r.counterpartId }
          : { ...base, account_id: r.counterpartId, transfer_account_id: source.id })
        break
    }
    if (inserts.length > before) counts.new++
  }
  const deletes = missing.filter((m) => m.decision === 'b').map((m) => m.id)
  counts.doubts += missing.length
  counts.pending += missing.filter((m) => m.decision === null || m.decision === 'later').length
  counts.changed = updates.length + deletes.length
  return { inserts, updates, deletes, errors, counts }
}
