/**
 * Revisões sob demanda (Ajustes → Importação): acham lançamentos que a importação de antes deixou repetidos ou
 * no tipo errado. Puras; a tela decide o que corrigir. Chaves de "Não é" em `dismissed`: rev-valor:/rev-estorno:/rev-mao:.
 */
import type { StoredTx } from '../import/plan'
import { valueTolerance, type ImportSettings } from './importSettings'
import { merchantKey } from './suggest'

export type ReviewTx = StoredTx & { originalDescription: string | null }
export type FixPatch = Record<string, string | number | boolean | null>
export interface Finding {
  key: string; kind: 'valor' | 'estorno' | 'mao'
  /** Fica (e recebe o patch, se houver) */
  keepId: string
  /** No valor e no lançado à mão: é apagado. No estorno: a compra (só referência) */
  otherId: string
  patch: FixPatch | null
  deletes: boolean
}

const id8 = (id: string) => id.slice(0, 8)
const prefix3 = (d: string) => merchantKey(d).replace(/ /g, '').slice(0, 3)
const sameName = (a: string, b: string) => { const p = prefix3(a); return p.length === 3 && p === prefix3(b) }
const sameSource = (a: ReviewTx, b: ReviewTx) => a.cardId === b.cardId && a.accountId === b.accountId
const days = (a: string, b: string) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000
const minus = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)

/** Mesmo dia, loja, origem e parcela, de importações DIFERENTES, com valor um pouco diferente: o mais novo fica. */
export function valueDuplicates(txs: readonly ReviewTx[], s: ImportSettings, fromDate: string, batchDates: ReadonlyMap<string, string>): Finding[] {
  const imported = txs.filter((t) => t.importBatchId !== null && t.date >= fromDate && (t.kind === 'expense' || t.kind === 'refund'))
  const used = new Set<string>()
  const out: Finding[] = []
  for (const a of imported) {
    if (used.has(a.id)) continue
    const b = imported.find((x) => x.id !== a.id && !used.has(x.id) && x.importBatchId !== a.importBatchId && x.date === a.date && x.kind === a.kind
      && sameSource(a, x) && x.installmentNumber === a.installmentNumber && x.installmentTotal === a.installmentTotal
      && sameName(a.description, x.description) && x.amountCents !== a.amountCents
      && Math.abs(x.amountCents - a.amountCents) <= valueTolerance(a.amountCents, s))
    if (!b) continue
    used.add(a.id).add(b.id)
    const aNewer = (batchDates.get(a.importBatchId ?? '') ?? '') > (batchDates.get(b.importBatchId ?? '') ?? '')
    const [keep, old] = aNewer ? [a, b] : [b, a]
    out.push({ key: `rev-valor:${id8(old.id)}|${id8(keep.id)}`, kind: 'valor', keepId: keep.id, otherId: old.id, patch: null, deletes: true })
  }
  return out
}

/** Entrada com o mesmo valor de uma compra da mesma loja e origem, até `limit` dias depois: vira Reembolso da compra. */
export function lateRefunds(txs: readonly ReviewTx[], limit: number, fromDate: string): Finding[] {
  const buys = txs.filter((t) => t.kind === 'expense')
  const credits = txs.filter((t) => t.date >= fromDate && (t.kind === 'income' || (t.kind === 'refund' && t.categoryId === null)))
  const used = new Set<string>()
  const out: Finding[] = []
  for (const c of credits) {
    const buy = buys.filter((p) => !used.has(p.id) && p.amountCents === c.amountCents && sameSource(p, c) && p.date <= c.date
      && days(p.date, c.date) <= limit && sameName(p.description, c.description)).sort((x, y) => y.date.localeCompare(x.date))[0]
    if (!buy) continue
    used.add(buy.id)
    out.push({ key: `rev-estorno:${id8(c.id)}|${id8(buy.id)}`, kind: 'estorno', keepId: c.id, otherId: buy.id, deletes: false,
      patch: { kind: 'refund', category_id: buy.categoryId, scope: buy.scope, needs_review: buy.categoryId === null } })
  }
  return out
}

/** Lançado à mão + o mesmo vindo de um arquivo (mesmo valor, origem e loja, ou até 3 dias): liga no manual e apaga o importado. */
export function manualTwins(txs: readonly ReviewTx[], months: number, today: string): Finding[] {
  const limit = months * 30
  const from = minus(today, limit)
  const manual = txs.filter((t) => t.importBatchId === null && t.fingerprint === null && t.date >= from)
  const imported = txs.filter((t) => t.importBatchId !== null)
  const used = new Set<string>()
  const out: Finding[] = []
  for (const m of manual) {
    const imp = imported.filter((i) => !used.has(i.id) && i.kind === m.kind && i.amountCents === m.amountCents && sameSource(i, m)
      && days(i.date, m.date) <= limit && (days(i.date, m.date) <= 3 || sameName(i.description, m.description)))
      .sort((x, y) => days(x.date, m.date) - days(y.date, m.date))[0]
    if (!imp) continue
    used.add(imp.id)
    const patch: FixPatch = {
      date: imp.date, amount_cents: imp.amountCents, original_description: imp.originalDescription ?? imp.description,
      fingerprint: imp.fingerprint, external_id: imp.externalId, category_id: m.categoryId ?? imp.categoryId,
      needs_review: (m.categoryId ?? imp.categoryId) === null,
    }
    if (imp.installmentNumber !== null) { patch.installment_number = imp.installmentNumber; patch.installment_total = imp.installmentTotal }
    if (imp.cardId !== null && imp.invoiceDue) patch.invoice_due = imp.invoiceDue
    out.push({ key: `rev-mao:${id8(m.id)}|${id8(imp.id)}`, kind: 'mao', keepId: m.id, otherId: imp.id, patch, deletes: true })
  }
  return out
}
