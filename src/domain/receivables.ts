/**
 * "A receber": gastos que eu pago por outras pessoas. A parte da pessoa não é gasto meu
 * (`spendingEffect` desconta); o recebimento é um settlement 'in' com a pessoa (não é receita).
 * O recebimento abate do saldo total da pessoa (sem ligar a cada gasto).
 */
import type { Cents } from '../lib/money'
import { formatCents } from '../lib/money'
import { shiftMonth, type YearMonth } from '../lib/months'
import { applyRules, type CategoryRule } from '../import/classify'
import { merchantKey } from './suggest'
import type { Tx } from './types'

export type ReceivableTx = Pick<Tx, 'id' | 'kind' | 'direction' | 'amountCents' | 'date' | 'cardId' | 'invoiceDue'> & {
  personId?: string | null
  personCents?: number | null
}

export type PersonStatus = 'open' | 'partial' | 'settled' | 'credit' | 'empty'

export interface PersonMonth {
  personId: string
  /** Saldo que sobrou dos meses anteriores (gastos − recebimentos) */
  previous: Cents
  /** Partes da pessoa nos gastos do mês (estorno conta negativo) */
  month: Cents
  /** Recebido no mês */
  received: Cents
  /** previous + month − received (negativo = crédito da pessoa) */
  due: Cents
  /** Lançamentos de gasto/estorno da pessoa no mês */
  count: number
  status: PersonStatus
}

type ShareInput = Pick<Tx, 'kind' | 'amountCents'> & { personId?: string | null; personCents?: number | null }

/** Parte da pessoa num gasto ou estorno (positiva). 0 sem pessoa ou no recebimento. */
export function personShare(t: ShareInput): Cents {
  if (!t.personId || (t.kind !== 'expense' && t.kind !== 'refund')) return 0
  return Math.min(t.personCents ?? t.amountCents, t.amountCents)
}

const signedShare = (t: ReceivableTx): Cents => (t.kind === 'refund' ? -personShare(t) : personShare(t))
const receipt = (t: ReceivableTx): Cents =>
  t.kind === 'settlement' && t.personId ? (t.direction === 'out' ? -t.amountCents : t.amountCents) : 0

function statusOf(m: Omit<PersonMonth, 'status'>): PersonStatus {
  if (m.due < 0) return 'credit'
  if (m.due === 0) return m.month !== 0 || m.received !== 0 ? 'settled' : 'empty'
  return m.received > 0 ? 'partial' : 'open'
}

/** Quanto cada pessoa deve no mês. Gasto pelo `monthOfTx` (fatura no cartão); recebimento pela data. */
export function receivableByPerson(
  txs: readonly ReceivableTx[], month: YearMonth, monthOfTx: (t: ReceivableTx) => YearMonth,
): Map<string, PersonMonth> {
  const acc = new Map<string, Omit<PersonMonth, 'status' | 'due'>>()
  for (const t of txs) {
    if (!t.personId) continue
    const share = signedShare(t)
    const got = receipt(t)
    if (share === 0 && got === 0) continue
    const m = acc.get(t.personId) ?? { personId: t.personId, previous: 0, month: 0, received: 0, count: 0 }
    if (share !== 0) {
      const tm = monthOfTx(t)
      if (tm < month) m.previous += share
      else if (tm === month) { m.month += share; m.count += 1 }
    }
    if (got !== 0) {
      const tm = t.date.slice(0, 7)
      if (tm < month) m.previous -= got
      else if (tm === month) m.received += got
    }
    acc.set(t.personId, m)
  }
  const out = new Map<string, PersonMonth>()
  for (const [id, m] of acc) {
    const base = { ...m, due: m.previous + m.month - m.received }
    out.set(id, { ...base, status: statusOf(base) })
  }
  return out
}

/** Gastos/estornos da pessoa no mês, pela data. */
export function receivableItems<T extends ReceivableTx>(
  txs: readonly T[], personId: string, month: YearMonth, monthOfTx: (t: T) => YearMonth,
): T[] {
  return txs
    .filter((t) => t.personId === personId && personShare(t) > 0 && monthOfTx(t) === month)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

export interface ShareItem { date: string; label: string; cents: Cents }

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Texto para "Copiar texto" (só data, nome limpo e valor). */
export function shareText(name: string, monthName: string, items: readonly ShareItem[], previous: Cents, total: Cents): string {
  const lines = [`Despesas de ${monthName} · ${name}`]
  for (const i of items) lines.push(`${ddmm(i.date)} ${i.label} — ${formatCents(i.cents)}`)
  if (previous !== 0) lines.push(`${previous > 0 ? 'Sobrou de antes' : 'Crédito de antes'} — ${formatCents(Math.abs(previous))}`)
  lines.push(`Total: ${formatCents(total)}`)
  return lines.join('\n')
}

/**
 * Só a MINHA parte dos lançamentos (para recorrentes, contas fixas e sugestões): gasto todo de outra pessoa
 * sai; com só uma parte, o valor vira o que sobra para mim.
 */
export function mineOnly<T extends ShareInput>(txs: readonly T[]): T[] {
  const out: T[] = []
  for (const t of txs) {
    const share = personShare(t)
    if (share === 0) { out.push(t); continue }
    const mine = t.amountCents - share
    if (mine > 0) out.push({ ...t, amountCents: mine })
  }
  return out
}

export interface PersonRuleSuggestion { pattern: string; personId: string; count: number }
type PersonRuleTx = { description: string; kind: string; scope: string; personId?: string | null; personCents?: number | null }

/**
 * "Sempre da X nesta loja?": a mesma pessoa em ≥ 3 compras INTEIRAS (pessoais) da mesma loja e em ≥ 80% das compras
 * pessoais dali. Fica de fora a loja que já tem regra com pessoa ou que foi dispensada (`ignored` = padrões).
 */
export function suggestPersonRules(txs: readonly PersonRuleTx[], rules: readonly CategoryRule[], ignored: ReadonlySet<string>): PersonRuleSuggestion[] {
  const byKey = new Map<string, PersonRuleTx[]>()
  for (const t of txs) {
    if (t.kind !== 'expense' || t.scope !== 'personal') continue
    const key = merchantKey(t.description)
    if (!key || ignored.has(key)) continue
    byKey.set(key, [...(byKey.get(key) ?? []), t])
  }
  const out: PersonRuleSuggestion[] = []
  for (const [pattern, list] of byKey) {
    if (applyRules(pattern, [...rules])?.personId) continue
    const counts = new Map<string, number>()
    for (const t of list) if (t.personId && !t.personCents) counts.set(t.personId, (counts.get(t.personId) ?? 0) + 1)
    const [personId, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['', 0]
    if (count >= 3 && count / list.length >= 0.8) out.push({ pattern, personId, count })
  }
  return out.sort((a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern))
}

/** Os 12 meses até `month` (do mais antigo ao atual): parte da pessoa nos gastos e o que ela pagou. */
export function personHistory(
  txs: readonly ReceivableTx[], personId: string, month: YearMonth, monthOfTx: (t: ReceivableTx) => YearMonth,
): { month: YearMonth; spent: Cents; received: Cents }[] {
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(month, i - 11))
  const out = months.map((m) => ({ month: m, spent: 0, received: 0 }))
  const byMonth = new Map(out.map((r) => [r.month, r]))
  for (const t of txs) {
    if (t.personId !== personId) continue
    const share = signedShare(t)
    const row = byMonth.get(monthOfTx(t))
    if (share !== 0 && row) row.spent += share
    const got = receipt(t)
    const paid = byMonth.get(t.date.slice(0, 7) as YearMonth)
    if (got !== 0 && paid) paid.received += got
  }
  return out
}
