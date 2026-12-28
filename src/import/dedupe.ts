import { merchantKey } from '../domain/suggest'
import type { ParsedRow } from './types'

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function normalizeDescription(d: string): string {
  return d.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim()
}

/**
 * Impressão digital de cada linha: origem + data + valor + descrição + ORDEM de ocorrência.
 * Duas compras iguais no mesmo dia recebem ordens 1 e 2, então continuam sendo duas.
 * Reimportar o mesmo arquivo (ou um período sobreposto) gera as mesmas impressões.
 */
export async function fingerprints(rows: ParsedRow[], sourceKey: string): Promise<string[]> {
  const seen = new Map<string, number>()
  const out: string[] = []
  for (const r of rows) {
    const base = `${sourceKey}|${r.date}|${r.signedCents}|${normalizeDescription(r.description)}`
    const occ = (seen.get(base) ?? 0) + 1
    seen.set(base, occ)
    out.push(await sha256Hex(`${base}|${occ}`))
  }
  return out
}

export interface ExistingTx {
  id: string
  date: string
  amountCents: number
  /** positivo = entrou, negativo = saiu (mesma convenção de ParsedRow) */
  signedCents: number
  description: string
  fingerprint: string | null
  externalId: string | null
  importBatchId: string | null
  installmentNumber?: number | null
  installmentTotal?: number | null
  /** Transferência/pagamento já trazido pelo extrato da OUTRA conta: a mesma operação vista do outro lado */
  otherSide?: boolean
}

export type RowStatus =
  | { kind: 'new' }
  | { kind: 'duplicate'; reason: 'fitid' | 'fingerprint' | 'other_side' | 'other_file' }
  | { kind: 'match'; txId: string; description: string; date: string }

function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000
}

/**
 * Classifica cada linha: nova, duplicada (já importada) ou possível correspondência
 * com um lançamento MANUAL (mesmo valor, até 3 dias de diferença).
 * Cada lançamento manual é usado no máximo uma vez.
 */
export function classifyRows(
  rows: ParsedRow[], fps: string[], existing: ExistingTx[],
  installments: ({ number: number; total: number } | null)[] = [],
): RowStatus[] {
  const byFp = new Set(existing.map((e) => e.fingerprint).filter((f): f is string => f !== null))
  const byFitid = new Set(existing.map((e) => e.externalId).filter((f): f is string => f !== null))
  const manual = existing.filter((e) => e.fingerprint === null && e.importBatchId === null && !e.otherSide)
  const otherSide = existing.filter((e) => e.otherSide === true)
  const imported = existing.filter((e) => e.fingerprint !== null && !e.otherSide)
  const usedManual = new Set<string>()
  const fitidInFile = new Map<string, number>()
  return rows.map((r, i) => {
    const fp = fps[i] ?? ''
    if (byFp.has(fp)) return { kind: 'duplicate', reason: 'fingerprint' }
    if (r.externalId) {
      if (byFitid.has(r.externalId)) return { kind: 'duplicate', reason: 'fitid' }
      const n = (fitidInFile.get(r.externalId) ?? 0) + 1
      fitidInFile.set(r.externalId, n)
    }
    const key = merchantKey(r.description)
    const inst = installments[i] ?? null
    // Mesmo lançamento já trazido por OUTRO arquivo da mesma origem (Excel aberto → PDF fechado; PDF → OFX):
    // mesma data, mesmo valor, mesma parcela e mesmo começo do nome.
    const prefix = key.slice(0, 3)
    const sibling = prefix.length === 3 ? imported.find((e) => !usedManual.has(e.id) && e.signedCents === r.signedCents && e.date === r.date &&
      (e.installmentNumber ?? null) === (inst?.number ?? null) && merchantKey(e.description).slice(0, 3) === prefix) : undefined
    if (sibling) {
      usedManual.add(sibling.id)
      return { kind: 'duplicate', reason: 'other_file' }
    }
    const twin = otherSide.find((o) => !usedManual.has(o.id) && o.signedCents === r.signedCents && daysBetween(o.date, r.date) <= 3)
    if (twin) {
      usedManual.add(twin.id)
      return { kind: 'duplicate', reason: 'other_side' }
    }
    const candidates = manual
      .filter((m) => !usedManual.has(m.id) && m.signedCents === r.signedCents && (
        daysBetween(m.date, r.date) <= 3 ||
        // Parcela "3/10" lançada à mão: casa pela parcela, mesmo com datas diferentes.
        (inst !== null && m.installmentNumber === inst.number && m.installmentTotal === inst.total && daysBetween(m.date, r.date) <= 45)))
      .sort((a, b) => {
        const sa = merchantKey(a.description) === key ? 0 : 1
        const sb = merchantKey(b.description) === key ? 0 : 1
        return sa - sb || daysBetween(a.date, r.date) - daysBetween(b.date, r.date)
      })
    const best = candidates[0]
    if (best) {
      usedManual.add(best.id)
      return { kind: 'match', txId: best.id, description: best.description, date: best.date }
    }
    return { kind: 'new' }
  })
}
