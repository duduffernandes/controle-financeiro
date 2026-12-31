/** Contas fixas encontradas no extrato: o mesmo gasto saindo da conta todo mês. Pura. */
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth } from '../lib/months'
import { labelOf, type CatLite } from './categoryTree'
import { mineOnly } from './receivables'
import { merchantKey } from './suggest'
import type { Tx } from './types'

export interface BillSuggestion { key: string; description: string; day: number; amountCents: Cents; estimated: boolean; categoryId: string | null }

/** Até 35% de diferença ainda é "a mesma conta" (luz, água variam). */
const SPREAD = 0.35
/** Olha os últimos 4 meses (contando o atual). */
const MONTHS = 4
/** Compras do dia a dia e investimento nunca são "conta fixa", mesmo saindo todo mês. */
const NOT_A_BILL = /SUPERMERC|\bMERCADO\b|ATACAD|HORTIFRUT|ACOUGUE|PADARIA|APLICA[CÇ][AÃ]O|\bCDB\b|\bRDB\b|\bLC[IA]\b|TESOURO|INVEST|POUPAN[CÇ]A|PREVIDENCIA/i

/**
 * Gastos da conta (sem cartão e sem parcela) da mesma origem em 2 meses diferentes ou mais, um por mês,
 * com valores parecidos. Fica de fora o que já tem conta a pagar com o mesmo nome e o que foi dispensado.
 */
export function suggestBills(
  txs: Tx[], bills: { description: string }[], dismissed: ReadonlySet<string>, today: IsoDate,
  /** Categorias que nunca viram conta fixa (Alimentação › Mercado, Investimentos e as subcategorias) */
  skipCategories: ReadonlySet<string> = new Set(),
): BillSuggestion[] {
  const from = shiftMonth(monthOf(today), -(MONTHS - 1))
  const known = new Set(bills.map((b) => merchantKey(b.description)).filter(Boolean))
  const groups = new Map<string, Tx[]>()
  for (const t of mineOnly(txs)) {
    if (t.kind !== 'expense' || t.cardId !== null || t.accountId === null || t.installmentTotal !== null) continue
    if (monthOf(t.date) < from || t.date > today) continue
    if ((t.categoryId !== null && skipCategories.has(t.categoryId)) || NOT_A_BILL.test(t.description)) continue
    const key = merchantKey(t.description)
    if (!key) continue
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const out: BillSuggestion[] = []
  for (const [merchant, list] of groups) {
    const key = `bill:${merchant}`
    if (known.has(merchant) || dismissed.has(key)) continue
    const byMonth = new Map<string, Tx[]>()
    for (const t of list) byMonth.set(monthOf(t.date), [...(byMonth.get(monthOf(t.date)) ?? []), t])
    // Uma por mês: mais de uma no mesmo mês é compra comum, não conta fixa
    if (byMonth.size < 2 || [...byMonth.values()].some((m) => m.length > 1)) continue
    const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date))
    const latest = sorted[0]
    if (!latest) continue
    if (sorted.some((t) => Math.abs(t.amountCents - latest.amountCents) > latest.amountCents * SPREAD)) continue
    out.push({
      key, description: latest.description, day: Number(latest.date.slice(8, 10)), amountCents: latest.amountCents,
      estimated: sorted.some((t) => t.amountCents !== latest.amountCents), categoryId: latest.categoryId,
    })
  }
  return out.sort((a, b) => b.amountCents - a.amountCents)
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Categorias que nunca viram conta fixa: Investimentos (e subcategorias) e Alimentação › Mercado. */
export function notBillCategories(cats: readonly CatLite[]): Set<string> {
  return new Set(cats.filter((c) => {
    const label = plain(labelOf(cats, c.id))
    return label.startsWith('investimento') || label.startsWith('alimentacao › mercado') || label === 'mercado'
  }).map((c) => c.id))
}
