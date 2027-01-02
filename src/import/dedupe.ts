import { merchantKey } from '../domain/suggest'
import type { ParsedRow } from './types'
import { DEFAULT_IMPORT_SETTINGS, manualDays, valueTolerance, type ImportSettings } from '../domain/importSettings'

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
  /** Quando o lote deste lançamento foi importado (legenda "por arquivo em dd/mm") */
  batchCreatedAt?: string | null
}

export type RowStatus =
  | { kind: 'new' }
  /** Já no app: `txId` = o lançamento que já existe; `since` = quando o lote dele foi importado (nulo = lançado à mão) */
  | { kind: 'duplicate'; reason: 'fitid' | 'fingerprint' | 'other_side' | 'other_file'; txId: string | null; since: string | null }
  /** Mesmo lançamento trazido por outro arquivo, com o valor ajustado pelo banco (dentro do limite) */
  | { kind: 'changed'; txId: string; oldCents: number; oldDate: string }
  /**
   * Lançamento MANUAL que parece ser esta linha. `same`: mesmo valor; `installment`: mesma parcela (liga sozinho);
   * `total`: lançado pelo valor TOTAL da compra parcelada. `oldCents` = valor com sinal do manual.
   */
  | { kind: 'match'; txId: string; description: string; date: string; mode: 'same' | 'installment' | 'total'; oldCents: number }

function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000
}

const prefix3 = (d: string) => merchantKey(d).replace(/ /g, '').slice(0, 3)

/**
 * Classifica cada linha: nova, já no app, valor ajustado pelo banco ou possível lançamento MANUAL.
 * Cada lançamento existente é usado no máximo uma vez.
 */
export function classifyRows(
  rows: ParsedRow[], fps: string[], existing: ExistingTx[],
  installments: ({ number: number; total: number } | null)[] = [],
  settings: ImportSettings = DEFAULT_IMPORT_SETTINGS,
): RowStatus[] {
  const byFp = new Map(existing.filter((e) => e.fingerprint !== null).map((e) => [e.fingerprint as string, e]))
  const byFitid = new Map(existing.filter((e) => e.externalId !== null).map((e) => [e.externalId as string, e]))
  const manual = existing.filter((e) => e.fingerprint === null && e.importBatchId === null && !e.otherSide)
  const otherSide = existing.filter((e) => e.otherSide === true)
  const imported = existing.filter((e) => e.fingerprint !== null && !e.otherSide)
  const used = new Set<string>()
  const maxManual = manualDays(settings)
  const dup = (reason: 'fitid' | 'fingerprint' | 'other_side' | 'other_file', e: ExistingTx): RowStatus => {
    used.add(e.id)
    return { kind: 'duplicate', reason, txId: e.id, since: e.batchCreatedAt ?? null }
  }
  return rows.map((r, i) => {
    const fp = fps[i] ?? ''
    const f = byFp.get(fp)
    if (f) return dup('fingerprint', f)
    if (r.externalId) {
      const x = byFitid.get(r.externalId)
      if (x) return dup('fitid', x)
    }
    const key = merchantKey(r.description)
    const inst = installments[i] ?? null
    // Mesmo lançamento já trazido por OUTRO arquivo da mesma origem (Excel aberto → PDF fechado; PDF → OFX):
    // mesma data, mesma parcela e mesmo começo do nome; valor igual, ou ajustado em centavos pelo banco.
    const prefix = key.slice(0, 3)
    const siblings = prefix.length === 3 ? imported.filter((e) => !used.has(e.id) && e.date === r.date &&
      (e.installmentNumber ?? null) === (inst?.number ?? null) && merchantKey(e.description).slice(0, 3) === prefix) : []
    const same = siblings.find((e) => e.signedCents === r.signedCents)
    if (same) return dup('other_file', same)
    const near = siblings
      .filter((e) => Math.sign(e.signedCents) === Math.sign(r.signedCents) && Math.abs(e.signedCents - r.signedCents) <= valueTolerance(e.signedCents, settings))
      .sort((a, b) => Math.abs(a.signedCents - r.signedCents) - Math.abs(b.signedCents - r.signedCents))[0]
    if (near) {
      used.add(near.id)
      return { kind: 'changed', txId: near.id, oldCents: near.signedCents, oldDate: near.date }
    }
    const twin = otherSide.find((o) => !used.has(o.id) && o.signedCents === r.signedCents && daysBetween(o.date, r.date) <= 3)
    if (twin) return dup('other_side', twin)
    const pfx = prefix3(r.description)
    const sameName = (m: ExistingTx) => pfx.length === 3 && prefix3(m.description) === pfx
    const candidates = manual
      .filter((m) => !used.has(m.id))
      .map((m) => {
        const d = daysBetween(m.date, r.date)
        if (inst !== null && m.installmentNumber === inst.number && m.installmentTotal === inst.total && m.signedCents === r.signedCents && d <= maxManual) return { m, mode: 'installment' as const, d }
        // Mesmo valor: até 3 dias; até o limite de meses só se o começo do nome também bate
        if (m.signedCents === r.signedCents && (d <= 3 || (d <= maxManual && sameName(m)))) return { m, mode: 'same' as const, d }
        // Compra parcelada lançada pelo TOTAL: valor ≈ parcela × total (centavos que sobram na 1ª parcela)
        if (inst !== null && inst.total > 1 && (m.installmentNumber ?? null) === null && d <= maxManual &&
          Math.sign(m.signedCents) === Math.sign(r.signedCents) && Math.abs(m.signedCents - r.signedCents * inst.total) <= 5 * inst.total) return { m, mode: 'total' as const, d }
        return null
      })
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .sort((a, b) => {
        const rank = (c: typeof a) => (c.mode === 'installment' ? 0 : c.mode === 'same' ? 1 : 2)
        const sa = merchantKey(a.m.description) === key ? 0 : 1
        const sb = merchantKey(b.m.description) === key ? 0 : 1
        return rank(a) - rank(b) || sa - sb || a.d - b.d
      })
    const best = candidates[0]
    if (best) {
      used.add(best.m.id)
      return { kind: 'match', txId: best.m.id, description: best.m.description, date: best.m.date, mode: best.mode, oldCents: best.m.signedCents }
    }
    return { kind: 'new' }
  })
}
