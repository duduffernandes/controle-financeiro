/**
 * Recorrentes (aba dos Lançamentos): compras que se repetem todo mês, encontradas sozinhas. Pura.
 * Regra: mesmo estabelecimento (merchantKey) em pelo menos 3 meses SEGUIDOS dos últimos 6, uma cobrança por mês,
 * valores a até 35% da mediana. Fica de fora parcela, receita e as categorias puladas (Investimentos, Mercado).
 */
import { daysInMonth, type IsoDate } from '../lib/dates'
import { mineOnly } from './receivables'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { SERVICES, UTILITY_RE } from './savings'
import { merchantKey } from './suggest'
import type { Scope, Tx } from './types'

export type RecurringBadge = 'fixa' | 'aumentou' | 'parecido' | 'parou' | 'varia'

export interface RecurringItem {
  /** merchantKey do estabelecimento */
  key: string
  description: string
  group: 'servicos' | 'casa'
  scope: Scope
  categoryId: string | null
  accountId: string | null
  cardId: string | null
  /** Dia do mês da última cobrança */
  day: number
  lastDate: IsoDate
  latest: Cents
  /** Até 3 últimos valores, do mais antigo para o mais recente */
  last: Cents[]
  /** Próxima cobrança esperada (nula se parou) */
  next: IsoDate | null
  badges: RecurringBadge[]
  /** Conta a pagar com o mesmo nome (conta fixa) */
  billId: string | null
  increaseCents: Cents
  increasePct: number
  /** Outros parecidos (mesmo tipo de serviço) */
  similar: string[]
}

export interface RecurringInput {
  txs: readonly Tx[]
  bills: readonly { id: string; description: string; archived: boolean }[]
  dismissed: ReadonlySet<string>
  today: IsoDate
  skipCategories?: ReadonlySet<string>
  categoryLabel?: (id: string | null) => string
}

const WINDOW = 6
const SPREAD = 0.35
const LATE_DAYS = 10

/** "Não é recorrente": some da lista de vez. */
export const notRecurringKey = (key: string) => `rec-nao:${key}`.slice(0, 80)
/** "Marcar como cancelada" no mês: some até aparecer cobrança num mês depois. */
export const cancelKey = (key: string, month: YearMonth) => `rec-cancelada:${month}:${key}`.slice(0, 80)

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length === 0 ? 0 : s.length % 2 ? (s[m] ?? 0) : Math.round(((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2)
}
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const dayIn = (ym: YearMonth, day: number): IsoDate => {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return `${ym}-${String(Math.min(day, daysInMonth(y, m))).padStart(2, '0')}`
}
const addDays = (d: IsoDate, n: number): IsoDate => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

function longestRun(months: YearMonth[]): number {
  let best = 0
  let run = 0
  let prev: YearMonth | null = null
  for (const m of [...months].sort()) {
    run = prev !== null && shiftMonth(prev, 1) === m ? run + 1 : 1
    best = Math.max(best, run)
    prev = m
  }
  return best
}

export function detectRecurring(input: RecurringInput): RecurringItem[] {
  const { today, dismissed } = input
  const skip = input.skipCategories ?? new Set<string>()
  const label = input.categoryLabel ?? (() => '')
  const from = shiftMonth(monthOf(today), -(WINDOW - 1))
  const groups = new Map<string, Tx[]>()
  for (const t of mineOnly(input.txs)) {
    if (t.kind !== 'expense' || t.installmentTotal !== null || t.date > today || monthOf(t.date) < from) continue
    if (t.categoryId !== null && skip.has(t.categoryId)) continue
    const key = merchantKey(t.description)
    if (key.length < 3) continue
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const billOf = new Map(input.bills.filter((b) => !b.archived).map((b) => [merchantKey(b.description), b.id]))
  const cancelled = new Map<string, YearMonth>()
  for (const k of dismissed) {
    const m = /^rec-cancelada:(\d{4}-\d{2}):(.+)$/.exec(k)
    if (m?.[1] && m[2]) cancelled.set(m[2], m[1] > (cancelled.get(m[2]) ?? '') ? m[1] : (cancelled.get(m[2]) ?? m[1]))
  }

  const out: RecurringItem[] = []
  for (const [key, list] of groups) {
    if (dismissed.has(notRecurringKey(key))) continue
    list.sort((a, b) => a.date.localeCompare(b.date))
    const months = list.map((t) => monthOf(t.date))
    if (new Set(months).size !== months.length) continue // duas no mesmo mês: compra comum
    if (longestRun(months) < 3) continue
    const values = list.map((t) => t.amountCents)
    const med = median(values)
    if (values.some((v) => Math.abs(v - med) > med * SPREAD)) continue
    const lastTx = list[list.length - 1]
    if (!lastTx) continue
    const cancelMonth = cancelled.get(key)
    if (cancelMonth && monthOf(lastTx.date) <= cancelMonth) continue

    const day = Number(lastTx.date.slice(8, 10))
    const expected = dayIn(shiftMonth(monthOf(lastTx.date), 1), day)
    const stopped = today > addDays(expected, LATE_DAYS)
    const last = values.slice(-3)
    const prior = last.slice(0, -1)
    const priorMed = median(prior)
    const increase = lastTx.amountCents - priorMed
    const flatBefore = prior.length >= 2 && prior.every((v) => Math.abs(v - priorMed) <= priorMed * 0.01)
    const rose = flatBefore && increase >= 100 && increase >= priorMed * 0.05
    const lastMed = median(last)
    const varies = !rose && Math.max(...last) - Math.min(...last) > lastMed * 0.05
    const billId = billOf.get(key) ?? null
    const cat = plain(label(lastTx.categoryId))
    const badges: RecurringBadge[] = []
    if (billId) badges.push('fixa')
    if (rose) badges.push('aumentou')
    if (varies) badges.push('varia')
    if (stopped) badges.push('parou')
    out.push({
      key, description: lastTx.description,
      group: lastTx.scope === 'household' || UTILITY_RE.test(key) || cat.startsWith('moradia') ? 'casa' : 'servicos',
      scope: lastTx.scope, categoryId: lastTx.categoryId, accountId: lastTx.accountId, cardId: lastTx.cardId,
      day, lastDate: lastTx.date, latest: lastTx.amountCents, last,
      next: stopped ? null : expected, badges, billId,
      increaseCents: rose ? increase : 0, increasePct: rose ? Math.round((increase / priorMed) * 100) : 0, similar: [],
    })
  }

  // Parecidos: mais de um serviço do mesmo tipo ainda ativo (dois de vídeo, por exemplo)
  for (const s of SERVICES) {
    const same = out.filter((r) => !r.badges.includes('parou') && s.re.test(r.key))
    if (same.length < 2) continue
    for (const r of same) {
      r.similar = same.filter((o) => o !== r).map((o) => o.key)
      r.badges.push('parecido')
    }
  }
  return out.sort((a, b) => (a.group === b.group ? b.latest - a.latest : a.group === 'servicos' ? -1 : 1))
}

export function recurringTotals(items: readonly RecurringItem[]): { monthly: Cents; yearly: Cents; found: number; fixed: number } {
  const monthly = items.filter((r) => !r.badges.includes('parou')).reduce((s, r) => s + r.latest, 0)
  return { monthly, yearly: monthly * 12, found: items.length, fixed: items.filter((r) => r.billId !== null).length }
}
