/**
 * Junta as parcelas de uma mesma compra, mesmo quando cada fatura escreve o nome de um jeito
 * (o PDF corta e põe em maiúsculas: "LOJA*EXEMPLOFIC"; o Excel traz o nome inteiro com a cidade:
 * "Loja*exemploficticia Cidade Bra") e quando a 1ª parcela tem os centavos que sobram da divisão.
 * Função pura, usada por Planejar → Parcelas e faturas e pelas parcelas futuras.
 */
import type { Cents } from '../lib/money'
import { shiftMonth, type YearMonth } from '../lib/months'
import type { Tx } from './types'

export interface InstallmentChain {
  /** Origem (cartão ou conta) + número da primeira parcela conhecida: estável entre recargas */
  key: string
  byNumber: Map<number, Tx>
  total: number
  /** Valor de uma parcela comum (sem os centavos extras da 1ª) */
  regularCents: Cents
  /** Nome da parcela mais recente (o Excel traz o nome inteiro) */
  description: string
  lastNum: number
  lastTx: Tx
  lastMonth: YearMonth
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')

/** Mesmo lugar: o começo do nome (só letras, sem maiúsculas) é igual, comparando até 12 letras e pelo menos 4. */
export function sameMerchant(a: string, b: string): boolean {
  const x = norm(a)
  const y = norm(b)
  const len = Math.min(x.length, y.length, 12)
  if (len < 4) return x === y && x.length > 0
  return x.slice(0, len) === y.slice(0, len)
}

const sourceOf = (t: Tx) => t.cardId ?? t.accountId ?? ''

export function installmentChains(txs: Tx[], monthOfTx: (t: Tx) => YearMonth): InstallmentChain[] {
  const items = txs
    .filter((t) => t.kind === 'expense' && t.installmentNumber !== null && t.installmentTotal !== null)
    .map((t) => ({ t, k: t.installmentNumber ?? 0, m: monthOfTx(t) }))
    .sort((a, b) => a.m.localeCompare(b.m) || a.k - b.k || a.t.id.localeCompare(b.t.id))
  const chains: (InstallmentChain & { source: string })[] = []

  for (const { t, k, m } of items) {
    const total = t.installmentTotal ?? 0
    const fits = (c: (typeof chains)[number], slack: number) => {
      if (c.source !== sourceOf(t) || c.total !== total || c.byNumber.has(k) || c.lastNum >= k) return false
      const expected = shiftMonth(c.lastMonth, k - c.lastNum)
      if (Math.abs(monthDiff(expected, m)) > slack) return false
      if (!sameMerchant(c.lastTx.description, t.description)) return false
      const onlyFirst = c.byNumber.size === 1 && c.byNumber.has(1)
      const tolerance = k === 1 || onlyFirst ? Math.max(1, total - 1) : 0
      return Math.abs(c.regularCents - t.amountCents) <= tolerance
    }
    const chain = chains.find((c) => fits(c, 0)) ?? chains.find((c) => fits(c, 1))
    if (!chain) {
      chains.push({
        source: sourceOf(t), key: `${sourceOf(t)}|${t.id}`, byNumber: new Map([[k, t]]), total,
        regularCents: t.amountCents, description: t.description, lastNum: k, lastTx: t, lastMonth: m,
      })
      continue
    }
    chain.byNumber.set(k, t)
    if (k !== 1) chain.regularCents = t.amountCents
    chain.description = t.description
    chain.lastNum = k
    chain.lastTx = t
    chain.lastMonth = m
  }
  return chains
}

function monthDiff(a: YearMonth, b: YearMonth): number {
  const [ay, am] = a.split('-').map(Number) as [number, number]
  const [by, bm] = b.split('-').map(Number) as [number, number]
  return (by - ay) * 12 + (bm - am)
}
