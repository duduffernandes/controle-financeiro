import type { ExistingTx, RowStatus } from '../import/dedupe'
import type { ParsedRow } from '../import/types'
import { merchantKey } from './suggest'

/** Onde a linha aparece no Conferir */
export type Section = 'doubt' | 'new' | 'existing'
/** O que o app quer que a pessoa decida */
export type DoubtKind = 'value' | 'refund' | 'manual' | 'total' | 'person'

const DAY = 86_400_000
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`)
const addDays = (d: string, n: number) => new Date(toMs(d) + n * DAY).toISOString().slice(0, 10)
const prefix3 = (d: string) => merchantKey(d).replace(/ /g, '').slice(0, 3)

/** Seção de cada linha do arquivo. `refundOf` = compra de que parece ser estorno; `personHint` = parece acerto de uma pessoa. */
export function sectionOf(status: RowStatus, refundOf: string | null, personHint: boolean): { section: Section; doubt: DoubtKind | null } {
  switch (status.kind) {
    case 'duplicate': return { section: 'existing', doubt: null }
    case 'changed': return { section: 'doubt', doubt: 'value' }
    case 'match':
      if (status.mode === 'installment') return { section: 'existing', doubt: null }
      return { section: 'doubt', doubt: status.mode === 'total' ? 'total' : 'manual' }
    case 'new':
      if (refundOf) return { section: 'doubt', doubt: 'refund' }
      if (personHint) return { section: 'doubt', doubt: 'person' }
      return { section: 'new', doubt: null }
  }
}

/**
 * Crédito que parece o estorno de uma compra já no app: mesmo valor, mesmo começo do nome, compra até `days` antes.
 * Cada compra serve para um crédito só. Devolve, por linha, a compra ou null.
 */
export function refundCandidates(rows: ParsedRow[], existing: ExistingTx[], days: number): (ExistingTx | null)[] {
  const used = new Set<string>()
  return rows.map((r) => {
    if (r.signedCents <= 0) return null
    const pfx = prefix3(r.description)
    if (pfx.length < 3) return null
    const hit = existing
      .filter((e) => !used.has(e.id) && e.signedCents === -r.signedCents && prefix3(e.description) === pfx &&
        toMs(e.date) <= toMs(r.date) && toMs(r.date) - toMs(e.date) <= days * DAY)
      .sort((a, b) => toMs(b.date) - toMs(a.date))[0]
    if (!hit) return null
    used.add(hit.id)
    return hit
  })
}

/**
 * "Sumiu do arquivo": veio numa importação ANTERIOR da mesma origem, está dentro do período do arquivo novo e não veio agora.
 * Parcelas 2+ ficam de fora (são datadas no mês anterior ao vencimento e confundiriam).
 */
export function missingFromFile(existing: ExistingTx[], period: { start: string; end: string }, sameSourceBatches: Set<string>, matched: Set<string>): ExistingTx[] {
  return existing.filter((e) => e.importBatchId !== null && sameSourceBatches.has(e.importBatchId) && !matched.has(e.id) &&
    !e.otherSide && (e.installmentNumber ?? 1) <= 1 && e.date >= period.start && e.date <= period.end)
}

/** Compras iguais no mesmo arquivo (mesmo dia, valor e lugar): só para avisar. Grupos de índices. */
export function sameInFile(rows: ParsedRow[]): number[][] {
  const groups = new Map<string, number[]>()
  rows.forEach((r, i) => {
    const k = `${r.date}|${r.signedCents}|${prefix3(r.description)}|${merchantKey(r.description).split(' ')[0] ?? ''}`
    groups.set(k, [...(groups.get(k) ?? []), i])
  })
  return [...groups.values()].filter((g) => g.length > 1)
}

/** Dias que ficaram sem importação entre o fim da última e o começo deste arquivo. */
export function periodGap(lastEnd: string | null, fileStart: string | null): { from: string; to: string } | null {
  if (!lastEnd || !fileStart) return null
  const from = addDays(lastEnd, 1)
  const to = addDays(fileStart, -1)
  return from <= to ? { from, to } : null
}
