/** Contas e cartões: conferir com o banco, última importação e ritmo de lançamentos. Puras. */
import { todayInSaoPaulo, type IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth } from '../lib/months'

/**
 * "Conferir saldo" / "Conferir fatura": compara o que o app calcula com o que o app do banco mostra.
 * Só mostra o resultado; não cria lançamento nem guarda o valor digitado. `diffCents` = banco − app.
 */
export function checkAgainstBank(appCents: Cents, bankCents: Cents): { ok: true } | { ok: false; diffCents: Cents } {
  return appCents === bankCents ? { ok: true } : { ok: false, diffCents: bankCents - appCents }
}

export interface BatchLike { id: string; account_id: string | null; card_id: string | null; created_at: string; row_count: number; period_end: IsoDate | null }
type Origin = { accountId: string } | { cardId: string }
const isFrom = (o: Origin, accountId: string | null, cardId: string | null) => ('accountId' in o ? accountId === o.accountId : cardId === o.cardId)

/** Importação mais recente da conta ou do cartão. */
export function lastImportOf<B extends BatchLike>(batches: readonly B[], o: Origin): B | null {
  return batches.filter((b) => isFrom(o, b.account_id, b.card_id)).sort((x, y) => y.created_at.localeCompare(x.created_at))[0] ?? null
}

const STALE_DAYS = 10

/** Dias desde a última importação, só quando passam de 10 (o aviso da tela). */
export function staleImportDays(lastCreatedAt: string | null, today: IsoDate): number | null {
  if (!lastCreatedAt) return null
  const day = todayInSaoPaulo(new Date(lastCreatedAt))
  const days = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86_400_000)
  return days > STALE_DAYS ? days : null
}

/** Média de lançamentos por mês nos 3 meses completos anteriores que tiveram algum (null sem histórico). */
export function perMonthCount(txs: readonly { date: IsoDate; accountId: string | null; cardId: string | null }[], o: Origin, today: IsoDate): number | null {
  const current = monthOf(today)
  const months = [1, 2, 3].map((k) => shiftMonth(current, -k))
  const counts = months.map((m) => txs.filter((t) => monthOf(t.date) === m && isFrom(o, t.accountId, t.cardId)).length).filter((n) => n > 0)
  return counts.length ? Math.round(counts.reduce((s, n) => s + n, 0) / counts.length) : null
}
