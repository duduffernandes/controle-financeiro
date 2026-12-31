/**
 * Parcelas nos Lançamentos: para cada parcela, quantas faltam, quando termina, o valor da compra inteira e
 * a fatura de cada parcela. Usa `installmentChains` (junta as parcelas da mesma compra). Pura.
 */
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { invoiceMonthOfTx } from './planning'
import { installmentChains, type InstallmentChain } from './installmentChains'
import type { Tx } from './types'

export interface InstallmentParcel { number: number; month: YearMonth; cents: Cents; known: boolean }
export interface InstallmentInfo {
  chainKey: string
  number: number; total: number
  /** Parcelas que faltam depois desta */
  left: number
  /** Mês (da fatura, no cartão) da última parcela */
  lastMonth: YearMonth
  totalCents: Cents
  /** Soma das parcelas depois desta */
  remainingCents: Cents
  isLast: boolean
  cents: Cents
  parcels: InstallmentParcel[]
}

function parcelsOf(c: InstallmentChain, monthOfTx: (t: Tx) => YearMonth): InstallmentParcel[] {
  const known = [...c.byNumber.entries()].sort((a, b) => a[0] - b[0])
  const [n0, t0] = known[0] ?? [1, c.lastTx]
  const base = monthOfTx(t0)
  return Array.from({ length: c.total }, (_, i) => {
    const number = i + 1
    const t = c.byNumber.get(number)
    return { number, month: t ? monthOfTx(t) : shiftMonth(base, number - n0), cents: t?.amountCents ?? c.regularCents, known: t !== undefined }
  })
}

export function installmentInfos(txs: Tx[], monthOfTx: (t: Tx) => YearMonth): Map<string, InstallmentInfo> {
  const out = new Map<string, InstallmentInfo>()
  for (const c of installmentChains(txs, monthOfTx)) {
    const parcels = parcelsOf(c, monthOfTx)
    const totalCents = parcels.reduce((s, p) => s + p.cents, 0)
    const lastMonth = parcels[parcels.length - 1]?.month ?? c.lastMonth
    for (const [number, t] of c.byNumber) {
      out.set(t.id, {
        chainKey: c.key, number, total: c.total, left: c.total - number, lastMonth, totalCents,
        remainingCents: parcels.filter((p) => p.number > number).reduce((s, p) => s + p.cents, 0),
        isLast: number === c.total, cents: t.amountCents, parcels,
      })
    }
  }
  return out
}

/** Resumo do filtro "Parcelados": quanto ainda falta pagar, quanto sai neste mês e quantas terminam. */
export function installmentSummary(infos: InstallmentInfo[]) {
  const ending = infos.filter((i) => i.isLast)
  return {
    count: infos.length,
    remainingCents: infos.reduce((s, i) => s + i.remainingCents, 0),
    perMonthCents: infos.reduce((s, i) => s + i.cents, 0),
    endingCount: ending.length,
    endingCents: ending.reduce((s, i) => s + i.cents, 0),
  }
}

/** Compras parceladas cuja última parcela cai em `month` e quanto deixa de sair por mês depois delas. */
export function installmentEndingsIn(txs: Tx[], monthOfTx: (t: Tx) => YearMonth, month: YearMonth): { count: number; freedCents: Cents } {
  let count = 0
  let freedCents = 0
  for (const c of installmentChains(txs, monthOfTx)) {
    const last = parcelsOf(c, monthOfTx)[c.total - 1]
    if (last?.month !== month) continue
    count++
    freedCents += last.cents
  }
  return { count, freedCents }
}

/** Mês de cada lançamento para as parcelas: no cartão, o mês da fatura que vence; na conta, o da data. */
export function txMonthFor(cards: { id: string; closingDay: number; dueDay: number }[]): (t: Tx) => YearMonth {
  const byId = new Map(cards.map((c) => [c.id, c]))
  return (t) => {
    const card = t.cardId ? byId.get(t.cardId) : undefined
    return card ? invoiceMonthOfTx(t, card) : monthOf(t.date)
  }
}
