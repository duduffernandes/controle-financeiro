import { z } from 'zod'

/** Limites da importação (Ajustes → Importação), por login em `user_preferences.import_settings`. */
export interface ImportSettings {
  /** "Valor mudou": até esta % do valor... */
  valuePct: number
  /** ...ou até estes centavos (vale o maior) */
  valueCents: number
  /** Estorno: procura a compra nos últimos N dias */
  refundDays: number
  /** Lançado à mão: reconhece até N meses de diferença na data */
  manualMonths: number
}

export const DEFAULT_IMPORT_SETTINGS: ImportSettings = { valuePct: 5, valueCents: 200, refundDays: 90, manualMonths: 2 }

const FIELDS = {
  valuePct: z.number().int().min(0).max(20),
  valueCents: z.number().int().min(0).max(2000),
  refundDays: z.number().int().min(7).max(730),
  manualMonths: z.number().int().min(1).max(12),
} as const

/** Lê o que veio do banco: campo ausente ou fora da faixa volta ao padrão (só aquele campo). */
export function parseImportSettings(raw: unknown): ImportSettings {
  const obj = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const out = { ...DEFAULT_IMPORT_SETTINGS }
  for (const k of Object.keys(FIELDS) as (keyof ImportSettings)[]) {
    const r = FIELDS[k].safeParse(obj[k])
    if (r.success) out[k] = r.data
  }
  return out
}

/** Diferença máxima, em centavos, para ainda ser "o mesmo lançamento com valor ajustado". */
export function valueTolerance(cents: number, s: ImportSettings): number {
  return Math.max(Math.round(Math.abs(cents) * s.valuePct / 100), s.valueCents)
}

/** Dias equivalentes ao limite de "lançado à mão". */
export const manualDays = (s: ImportSettings) => s.manualMonths * 30
