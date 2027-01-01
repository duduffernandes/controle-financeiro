/**
 * Entradas previstas (salário, freelas, aluguel recebido...): sugestões a partir das receitas, quais já
 * entraram no mês e os eventos futuros para o saldo previsto e a linha do tempo. Funções puras.
 */
import { daysInMonth, type IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'
import { monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { merchantKey } from './suggest'

export interface IncomePlan { id: string; description: string; amountCents: Cents; varies: boolean; day: number; archived: boolean }
export interface IncomeRow {
  date: IsoDate; amountCents: Cents; description: string
  /** Para as sugestões: lançamento ainda a revisar, tipo e nome da categoria */
  needsReview?: boolean; categoryKind?: 'income' | 'expense' | null; categoryName?: string | null
}
export interface SuggestOptions {
  /** Com a data de hoje, o que não aparece há mais de 2 meses (parou) não é sugerido */
  today?: IsoDate
  /** Nomes que não são entrada: a própria pessoa (Pix entre suas contas) e as pessoas do "A receber" (reembolsos) */
  excludeNames?: readonly string[]
}
export interface IncomeSuggestion { key: string; description: string; day: number; amountCents: Cents; varies: boolean }
export interface CashEvent { date: IsoDate; amountCents: Cents; title: string }

/** Dias até 4 de diferença são a mesma entrada (o salário que cai no dia 5 ou no dia 7). */
const SAME_DAY_BAND = 4
/** Rendimentos pequenos não viram entrada prevista. */
const MIN_CENTS = 5000
/** Diferença acima disso marca "o valor varia". */
const VARIES = 0.05
/** Quanto antes ou depois do dia previsto uma entrada ainda conta como recebida. */
const RECEIVED_WINDOW = 7
/** Sem aparecer há mais que isso, a entrada "parou" (não é sugerida). */
const STOPPED_DAYS = 62
/** Resgate, aplicação e rendimento não são entrada que se repete (o dinheiro já era seu). */
const NOT_INCOME = /resgat|aplica|invest|rendiment|\bcdb\b|tesouro|poupan/i

const pad = (n: number) => n.toString().padStart(2, '0')
/** Dia do mês; 29–31 viram o último dia em meses mais curtos. */
export function dayIn(ym: YearMonth, day: number): IsoDate {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return `${y}-${pad(m)}-${pad(Math.min(day, daysInMonth(y, m)))}`
}
const dayNum = (d: IsoDate) => Number(d.slice(8, 10))
const toTime = (d: IsoDate) => Date.parse(`${d}T12:00:00Z`)
const daysBetween = (a: IsoDate, b: IsoDate) => Math.round((toTime(b) - toTime(a)) / 86_400_000)
/** Distância entre dias do mês dando a volta (30 e 1º estão a 1 dia). */
const dayGap = (a: number, b: number) => { const d = Math.abs(a - b); return Math.min(d, 31 - d) }
const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Palavras dos nomes (só as com 3+ letras), para achar "PIX TRANSF FULANO" mas não "FULANINHA". */
function nameWords(names: readonly string[]): string[] {
  return [...new Set(names.flatMap((n) => plain(n).split(/[^a-z]+/).filter((w) => w.length >= 3)))]
}
const hasWord = (text: string, words: readonly string[]) => {
  const t = plain(text).split(/[^a-z]+/)
  return words.some((w) => t.includes(w))
}
/** O valor do meio dos últimos 3 (com 2, o mais recente). */
function middleOfLast3(rowsNewestFirst: IncomeRow[]): Cents {
  const last = rowsNewestFirst.slice(0, 3)
  if (last.length < 3) return last[0]?.amountCents ?? 0
  return [...last].map((r) => r.amountCents).sort((a, b) => a - b)[1] ?? 0
}

/** Receitas que se repetem (mesma origem, dia parecido) em 2 meses ou mais e ainda não cadastradas. */
export function suggestIncomePlans(incomes: IncomeRow[], existing: IncomePlan[], dismissed: ReadonlySet<string>, opts: SuggestOptions = {}): IncomeSuggestion[] {
  const names = nameWords(opts.excludeNames ?? [])
  const byMerchant = new Map<string, IncomeRow[]>()
  for (const r of incomes) {
    if (r.amountCents < MIN_CENTS || r.needsReview || r.categoryKind === 'expense') continue
    if (NOT_INCOME.test(r.description) || (r.categoryName && NOT_INCOME.test(r.categoryName))) continue
    if (names.length && hasWord(r.description, names)) continue
    const key = merchantKey(r.description)
    if (!key) continue
    byMerchant.set(key, [...(byMerchant.get(key) ?? []), r])
  }
  const out: IncomeSuggestion[] = []
  for (const [merchant, rows] of byMerchant) {
    // Faixas de dia: cada entrada vai para a faixa cujo dia está a até 4 dias
    const bands: IncomeRow[][] = []
    for (const r of [...rows].sort((a, b) => dayNum(a.date) - dayNum(b.date))) {
      const band = bands.find((b) => b.some((x) => dayGap(dayNum(x.date), dayNum(r.date)) <= SAME_DAY_BAND))
      if (band) band.push(r)
      else bands.push([r])
    }
    for (const band of bands) {
      if (new Set(band.map((r) => monthOf(r.date))).size < 2) continue
      const newest = [...band].sort((a, b) => b.date.localeCompare(a.date))
      const latest = newest[0]
      if (!latest) continue
      if (opts.today && daysBetween(latest.date, opts.today) > STOPPED_DAYS) continue
      const day = dayNum(latest.date)
      const amount = middleOfLast3(newest)
      const key = `income:${merchant}|${day}`
      if (dismissed.has(key)) continue
      // Já cadastrada: mesmo nome, ou outro nome ("Salário") com valor parecido (até 10%), em dia perto
      if (existing.some((p) => dayGap(p.day, day) <= SAME_DAY_BAND
        && (merchantKey(p.description) === merchant || Math.abs(p.amountCents - amount) <= amount * 0.1))) continue
      const varies = newest.slice(0, 6).some((r) => Math.abs(r.amountCents - amount) > amount * VARIES)
      out.push({ key, description: latest.description, day, amountCents: amount, varies })
    }
  }
  return out.sort((a, b) => b.amountCents - a.amountCents)
}

/**
 * Quais entradas previstas já entraram no mês: receita a até 7 dias do dia previsto, da mesma origem ou com
 * valor parecido (até 30%; qualquer valor se "varia"). A mais parecida primeiro; cada receita conta uma vez.
 */
export function receivedPlans(plans: IncomePlan[], incomes: IncomeRow[], month: YearMonth): Set<string> {
  const pairs: { plan: string; income: number; score: number }[] = []
  plans.forEach((p) => {
    if (p.archived) return
    const due = dayIn(month, p.day)
    const key = merchantKey(p.description)
    incomes.forEach((r, i) => {
      if (Math.abs(daysBetween(due, r.date)) > RECEIVED_WINDOW) return
      const diff = Math.abs(r.amountCents - p.amountCents) / p.amountCents
      const same = key !== '' && merchantKey(r.description) === key
      if (!same && !p.varies && diff > 0.3) return
      pairs.push({ plan: p.id, income: i, score: (same ? 0 : 1) + diff })
    })
  })
  const done = new Set<string>()
  const used = new Set<number>()
  for (const x of pairs.sort((a, b) => a.score - b.score)) {
    if (done.has(x.plan) || used.has(x.income)) continue
    done.add(x.plan)
    used.add(x.income)
  }
  return done
}

/** Entradas previstas ainda não recebidas, de hoje até `until`, mês a mês. */
export function expectedIncomeEvents(plans: IncomePlan[], incomes: IncomeRow[], today: IsoDate, until: IsoDate): CashEvent[] {
  const active = plans.filter((p) => !p.archived)
  const events: CashEvent[] = []
  for (let m = monthOf(today); m <= monthOf(until); m = shiftMonth(m, 1)) {
    const got = receivedPlans(active, incomes, m)
    for (const p of active) {
      const date = dayIn(m, p.day)
      if (date < today || date > until || got.has(p.id)) continue
      events.push({ date, amountCents: p.amountCents, title: p.description })
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date))
}

/** Sem entrada cadastrada, o saldo previsto usa as que se repetem (as sugestões) como se estivessem cadastradas. */
export function plansFromSuggestions(s: IncomeSuggestion[]): IncomePlan[] {
  return s.map((x) => ({ id: `sug:${x.key}`, description: x.description, amountCents: x.amountCents, varies: x.varies, day: x.day, archived: false }))
}

/**
 * Entradas cadastradas que pararam: ativas, criadas antes do começo dos 2 meses anteriores, sem receber em nenhum
 * deles nem no mês atual. Só avisa ("Parou?"); quem decide arquivar é a pessoa.
 */
export function stoppedPlans(plans: IncomePlan[], incomes: IncomeRow[], today: IsoDate, createdAt: ReadonlyMap<string, string>): string[] {
  const month = monthOf(today)
  const months = [shiftMonth(month, -2), shiftMonth(month, -1), month]
  const start = `${months[0]}-01`
  return plans.filter((p) => {
    if (p.archived) return false
    const created = createdAt.get(p.id)
    if (!created || created.slice(0, 10) >= start) return false
    return months.every((m) => !receivedPlans([p], incomes, m).has(p.id))
  }).map((p) => p.id)
}
