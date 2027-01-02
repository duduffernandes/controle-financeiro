/** Histórico de importações: selos de cada lote e a última importação de uma conta ou cartão. Pura. */
import { formatDateBR, todayInSaoPaulo, type IsoDate } from '../lib/dates'

export interface HistoryBatch {
  id: string; card_id: string | null; account_id: string | null; created_at: string; period_end: string | null
  new_count: number; existing_count: number; changed_count: number; doubt_count: number; pending_count: number
}
export interface BatchBadge { tone: 'ok' | 'warn' | 'muted'; text: string }

const n = (v: number, um: string, varios: string) => `${v} ${v === 1 ? um : varios}`

export function batchBadges(b: HistoryBatch): BatchBadge[] {
  const out: BatchBadge[] = []
  if (b.new_count > 0) out.push({ tone: 'ok', text: n(b.new_count, 'novo', 'novos') })
  else out.push({ tone: 'muted', text: `0 novos · ${b.existing_count} no app` })
  if (b.changed_count > 0) out.push({ tone: 'warn', text: n(b.changed_count, 'alterado', 'alterados') })
  if (b.pending_count > 0) out.push({ tone: 'warn', text: n(b.pending_count, 'dúvida pendente', 'dúvidas pendentes') })
  return out
}

const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)

export function lastImportText(b: HistoryBatch, today: IsoDate): string {
  const day = todayInSaoPaulo(new Date(b.created_at))
  const d = daysBetween(day, today)
  const ago = d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`
  return [`Última importação: ${formatDateBR(day).slice(0, 5)} (${ago})`, n(b.new_count, 'novo', 'novos'),
    b.period_end ? `até ${formatDateBR(b.period_end).slice(0, 5)}` : null].filter(Boolean).join(' · ')
}
