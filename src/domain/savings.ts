/**
 * Sugestões de economia (Fase 6): só regras automáticas sobre os dados que a pessoa pode ver.
 * Visão "Meu" = meus lançamentos PESSOAIS; visão "Casa" = gastos marcados como Casa (dos dois).
 * Nunca misturamos as duas, para a Casa não revelar nada pessoal.
 */
import { displayName } from './cleanName'
import type { IsoDate } from '../lib/dates'
import { formatCents, type Cents } from '../lib/money'
import { monthLabel, monthOf, shiftMonth, type YearMonth } from '../lib/months'
import { merchantKey } from './suggest'

export interface SpendItem {
  id: string
  date: IsoDate
  /** Positivo = gasto; negativo = estorno */
  cents: Cents
  description: string
  categoryId: string | null
  installment: boolean
  outsideAverage: boolean
}

export type Target =
  | { type: 'merchant'; key: string }
  | { type: 'merchants'; keys: string[] }
  | { type: 'category'; id: string }
  | { type: 'fees' }
  | { type: 'none' }

export interface Saving {
  /** Chave estável (para "vou fazer / adiar / ignorar") */
  key: string
  rule: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  title: string
  found: string
  action: string
  monthly: Cents | null
  yearly: Cents | null
  /** Conta explicada, ou motivo de não haver valor */
  math: string
  evidence: string[]
  target: Target
  /** Referência mensal para medir a economia realizada (quando há alvo) */
  baseline: Cents | null
  /** Para ordenar: economia anual, ou valor único (cobrança em dobro) */
  impact: Cents
}

export interface SavingsInput {
  items: SpendItem[]
  today: IsoDate
  /** Meses que têm dados (importação ou lançamento). Mês sem dados não é mês com gasto zero. */
  dataMonths: Set<YearMonth>
  categoryName: (id: string | null) => string
  /** Só na visão "Meu": renda por mês e parcelas já comprometidas no mês que vem */
  incomeByMonth?: Map<YearMonth, Cents>
  installmentsNextMonth?: Cents
}

const brl = (c: Cents) => formatCents(c)
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length === 0 ? 0 : s.length % 2 ? (s[m] ?? 0) : Math.round(((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2)
}
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const FEE_RE = /\b(tarifa|tar\b|anuidade|juros|multa|iof|encargo|mora|cesta de servicos|pacote de servicos|rotativo)/
export const UTILITY_RE = /\b(luz|energia|enel|light|cemig|copel|celpe|coelba|cpfl|equatorial|neoenergia|agua|saneamento|sabesp|cedae|copasa|embasa|compesa|sanepar|caesb|gas|comgas|naturgy|ultragaz|internet|fibra|vivo|claro|tim|oi|net)\b/
export const SERVICES: { group: string; label: string; re: RegExp }[] = [
  { group: 'video', label: 'streaming de vídeo', re: /\b(netflix|disney|hbo|max|prime video|amazon prime|globoplay|paramount|star|apple tv|crunchyroll|mubi)\b/ },
  { group: 'music', label: 'streaming de música', re: /\b(spotify|deezer|tidal|youtube music|apple music|amazon music)\b/ },
  { group: 'storage', label: 'armazenamento em nuvem', re: /\b(icloud|google one|dropbox|onedrive)\b/ },
]
// Essenciais ou de valor que varia pelo uso: não faz sentido "cancele a assinatura"
const ESSENTIAL_CATS = /^(moradia|educacao|saude|impostos)\b|^alimentacao › mercado|^transporte › (combustivel|ipva)/

// O nome da categoria vem como "Grupo › Subcategoria": o grupo Financeiro inteiro conta como tarifa.
const isFee = (i: SpendItem, cat: string) => FEE_RE.test(norm(i.description)) || /^financeiro\b|tarifas e juros/.test(norm(cat))
const isUtility = (i: SpendItem) => UTILITY_RE.test(merchantKey(i.description))

/** Meses completos com dados, do mais recente para o mais antigo. */
export function completeMonths(today: IsoDate, dataMonths: Set<YearMonth>, max = 12): YearMonth[] {
  const out: YearMonth[] = []
  for (let k = 1; k <= 24 && out.length < max; k++) {
    const m = shiftMonth(monthOf(today), -k)
    if (dataMonths.has(m)) out.push(m)
  }
  return out
}

/** Quanto foi gasto num mês no alvo medido (para a economia realizada). */
export function measure(items: SpendItem[], target: Target, month: YearMonth, categoryName: (id: string | null) => string): Cents {
  let s = 0
  for (const i of items) {
    if (monthOf(i.date) !== month) continue
    const ok = target.type === 'merchant' ? merchantKey(i.description) === target.key
      : target.type === 'merchants' ? target.keys.includes(merchantKey(i.description))
        : target.type === 'category' ? i.categoryId === target.id
          : target.type === 'fees' ? isFee(i, categoryName(i.categoryId))
            : false
    if (ok) s += i.cents
  }
  return s
}

/**
 * Economia realizada depois de "vou fazer": soma, em cada mês COMPLETO com dados depois do mês
 * em que a pessoa decidiu, quanto ficou abaixo da referência. Meses que não caíram contam zero.
 */
export function realized(items: SpendItem[], target: Target, baseline: Cents, startedOn: IsoDate, today: IsoDate,
  dataMonths: Set<YearMonth>, categoryName: (id: string | null) => string): { months: number; saved: Cents; lastMonth: Cents | null } {
  const months = completeMonths(today, dataMonths, 24).filter((m) => m > monthOf(startedOn)).reverse()
  let saved = 0
  let lastMonth: Cents | null = null
  for (const m of months) {
    const spent = measure(items, target, m, categoryName)
    saved += Math.max(0, baseline - spent)
    lastMonth = spent
  }
  return { months: months.length, saved, lastMonth }
}

interface Recurring { key: string; description: string; items: SpendItem[]; months: YearMonth[]; latest: Cents; earlierMedian: Cents }

/** Cobranças que se repetem: mesmo estabelecimento em ≥ 3 dos últimos 4 meses completos, valores parecidos. */
export function findRecurring(items: SpendItem[], today: IsoDate, dataMonths: Set<YearMonth>): Recurring[] {
  const recent = completeMonths(today, dataMonths, 4)
  if (recent.length < 3) return []
  const oldest = recent[recent.length - 1] ?? ''
  const groups = new Map<string, SpendItem[]>()
  for (const i of items) {
    if (i.cents <= 0 || i.installment || monthOf(i.date) < shiftMonth(oldest, -8)) continue
    const k = merchantKey(i.description)
    if (k.length < 3) continue
    groups.set(k, [...(groups.get(k) ?? []), i])
  }
  const out: Recurring[] = []
  for (const [key, list] of groups) {
    list.sort((a, b) => a.date.localeCompare(b.date))
    const byMonth = new Map<YearMonth, SpendItem[]>()
    for (const i of list) byMonth.set(monthOf(i.date), [...(byMonth.get(monthOf(i.date)) ?? []), i])
    const hits = recent.filter((m) => byMonth.has(m))
    if (hits.length < 3) continue
    // No máximo uma cobrança por mês (senão é compra frequente, não assinatura)
    if ([...byMonth.values()].some((v) => v.length > 1)) continue
    const values = list.map((i) => i.cents)
    const med = median(values)
    // Valores parecidos: todos dentro de ±35% da mediana (permite reajuste)
    if (values.some((v) => Math.abs(v - med) > med * 0.35)) continue
    const last = list[list.length - 1]
    if (!last) continue
    out.push({
      key, description: last.description, items: list, months: [...byMonth.keys()].sort(),
      latest: last.cents, earlierMedian: median(values.slice(0, -1)),
    })
  }
  return out
}

export function buildSavings(input: SavingsInput): Saving[] {
  const { today, dataMonths, categoryName } = input
  // Dinheiro investido não é gasto a cortar
  const items = input.items.filter((i) => !/^investimento/.test(norm(categoryName(i.categoryId))))
  const out: Saving[] = []
  const complete = completeMonths(today, dataMonths)
  const recurring = findRecurring(items, today, dataMonths)
  const utilityKeys = new Set(recurring.filter((r) => r.items.some(isUtility)).map((r) => r.key))

  // 1 e 2. Assinaturas / recorrências e aumento de preço
  for (const r of recurring) {
    if (utilityKeys.has(r.key)) continue
    const cat = norm(categoryName(r.items[r.items.length - 1]?.categoryId ?? null))
    if (ESSENTIAL_CATS.test(cat) || r.items.some((i) => isFee(i, cat))) continue
    out.push({
      key: `recorrente:${r.key}`, rule: 1,
      title: `Cobrança recorrente: ${displayName(r.description)}`,
      found: `Aparece todo mês desde ${monthLabel(r.months[0] ?? '').toLowerCase()}, hoje ${brl(r.latest)} por mês.`,
      action: 'Confira se ainda usa. Se não, cancele; se usa pouco, veja um plano mais barato.',
      monthly: r.latest, yearly: r.latest * 12,
      math: `Se cancelar: ${brl(r.latest)} × 12 meses = ${brl(r.latest * 12)} por ano.`,
      evidence: r.items.map((i) => i.id), target: { type: 'merchant', key: r.key }, baseline: r.latest, impact: r.latest * 12,
    })
    const diff = r.latest - r.earlierMedian
    if (r.items.length >= 3 && diff >= 100 && diff >= r.earlierMedian * 0.05) {
      out.push({
        key: `aumento:${r.key}:${r.latest}`, rule: 2,
        title: `${displayName(r.description)} ficou mais caro`,
        found: `Passou de ${brl(r.earlierMedian)} para ${brl(r.latest)} (+${Math.round((diff / r.earlierMedian) * 100)}%).`,
        action: 'Peça para manter o preço antigo, procure promoção ou troque de plano.',
        monthly: diff, yearly: diff * 12,
        math: `Diferença de ${brl(diff)} por mês × 12 = ${brl(diff * 12)} por ano.`,
        evidence: r.items.slice(-3).map((i) => i.id), target: { type: 'merchant', key: r.key }, baseline: r.latest, impact: diff * 12,
      })
    }
  }

  // 3. Possível cobrança duplicada (mesmo lugar e valor em até 2 dias, últimos 60 dias)
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10)
  const recentItems = items.filter((i) => i.date >= since && i.cents > 0 && !i.installment)
  const sameKey = new Map<string, SpendItem[]>()
  for (const i of recentItems) {
    const k = `${merchantKey(i.description)}|${i.cents}`
    sameKey.set(k, [...(sameKey.get(k) ?? []), i])
  }
  for (const [k, list] of sameKey) {
    if (list.length < 2 || list.length > 3) continue // muitas vezes = hábito (café, ônibus), não erro
    list.sort((a, b) => a.date.localeCompare(b.date))
    for (let n = 1; n < list.length; n++) {
      const a = list[n - 1]
      const b = list[n]
      if (!a || !b) continue
      const days = (Date.parse(b.date) - Date.parse(a.date)) / 86_400_000
      if (days > 2) continue
      out.push({
        key: `duplicada:${a.id}:${b.id}`, rule: 3,
        title: `Possível cobrança em dobro: ${displayName(b.description)}`,
        found: `${brl(b.cents)} cobrado duas vezes${days === 0 ? ' no mesmo dia' : ` em ${days} dia${days > 1 ? 's' : ''}`}.`,
        action: 'Se foi uma compra só, peça o estorno à loja ou ao banco. Se foram duas, ignore.',
        monthly: null, yearly: null,
        math: `Cobrança única: se for engano, você recupera ${brl(b.cents)}. Não é economia mensal.`,
        evidence: [a.id, b.id], target: { type: 'none' }, baseline: null, impact: b.cents,
      })
      break
    }
    void k
  }

  // 4. Serviços parecidos ao mesmo tempo
  const active = recurring.filter((r) => complete[0] !== undefined && r.months.includes(complete[0]))
  for (const s of SERVICES) {
    const same = active.filter((r) => s.re.test(r.key))
    if (same.length < 2) continue
    const cheapest = same.reduce((a, b) => (b.latest < a.latest ? b : a))
    const total = same.reduce((t, r) => t + r.latest, 0)
    out.push({
      key: `parecidos:${s.group}:${same.map((r) => r.key).sort().join('+')}`, rule: 4,
      title: `${same.length} serviços de ${s.label} ao mesmo tempo`,
      found: `${same.map((r) => `${r.description} (${brl(r.latest)})`).join(', ')}: ${brl(total)} por mês juntos.`,
      action: 'Fique com um e reveze: assine outro só no mês em que for assistir/ouvir.',
      monthly: cheapest.latest, yearly: cheapest.latest * 12,
      math: `Cancelando o mais barato (${cheapest.description}): ${brl(cheapest.latest)} × 12 = ${brl(cheapest.latest * 12)} por ano.`,
      evidence: same.flatMap((r) => r.items.slice(-1).map((i) => i.id)),
      target: { type: 'merchants', keys: same.map((r) => r.key) }, baseline: total, impact: cheapest.latest * 12,
    })
  }

  // 5. Tarifas, anuidade, juros, multas, IOF (média dos últimos 3 meses completos)
  const last3 = complete.slice(0, 3)
  if (last3.length > 0) {
    const fees = items.filter((i) => last3.includes(monthOf(i.date)) && isFee(i, categoryName(i.categoryId)))
    const total = fees.reduce((s, i) => s + i.cents, 0)
    const monthly = Math.round(total / last3.length)
    if (monthly >= 100) {
      out.push({
        key: 'tarifas', rule: 5,
        title: 'Tarifas, juros e encargos',
        found: `${brl(total)} em ${fees.length} cobrança${fees.length > 1 ? 's' : ''} nos últimos ${last3.length} ${last3.length > 1 ? 'meses' : 'mês'}.`,
        action: 'Peça isenção ou um pacote de tarifas menor, negocie a anuidade e evite pagar a fatura parcelada ou o mínimo.',
        monthly, yearly: monthly * 12,
        math: `Média de ${brl(monthly)} por mês (${brl(total)} ÷ ${last3.length}) × 12 = ${brl(monthly * 12)} por ano.`,
        evidence: fees.map((i) => i.id), target: { type: 'fees' }, baseline: monthly, impact: monthly * 12,
      })
    }
  }

  // 6 e 7. Categoria acima da média; muitos gastos pequenos
  const [ref, ...before] = complete
  if (ref) {
    const prior = before.slice(0, 3)
    const byCat = (m: YearMonth) => {
      const map = new Map<string, number>()
      for (const i of items) if (monthOf(i.date) === m && i.categoryId && !i.outsideAverage) map.set(i.categoryId, (map.get(i.categoryId) ?? 0) + i.cents)
      return map
    }
    const now = byCat(ref)
    const priorMaps = prior.map(byCat)
    if (prior.length > 0) {
      for (const [cat, spent] of now) {
        const avg = Math.round(priorMaps.reduce((s, m) => s + (m.get(cat) ?? 0), 0) / prior.length)
        const diff = spent - avg
        if (avg <= 0 || diff < 5000 || spent < avg * 1.2) continue
        out.push({
          key: `categoria:${cat}:${ref}`, rule: 6,
          title: `${categoryName(cat)} acima da média`,
          found: `${monthLabel(ref)}: ${brl(spent)}, contra média de ${brl(avg)} (${prior.length} ${prior.length > 1 ? 'meses' : 'mês'} antes). +${Math.round((diff / avg) * 100)}%.`,
          action: `Veja o que pesou e tente voltar para perto de ${brl(avg)} por mês.`,
          monthly: diff, yearly: diff * 12,
          math: `Voltando à média: ${brl(spent)} − ${brl(avg)} = ${brl(diff)} por mês × 12 = ${brl(diff * 12)} por ano.`,
          evidence: items.filter((i) => monthOf(i.date) === ref && i.categoryId === cat).map((i) => i.id),
          target: { type: 'category', id: cat }, baseline: spent, impact: diff * 12,
        })
      }
    }
    const small = new Map<string, SpendItem[]>()
    for (const i of items) {
      if (monthOf(i.date) !== ref || i.cents <= 0 || i.cents > 3000 || !i.categoryId) continue
      small.set(i.categoryId, [...(small.get(i.categoryId) ?? []), i])
    }
    for (const [cat, list] of small) {
      const total = list.reduce((s, i) => s + i.cents, 0)
      if (list.length < 8 || total < 10000) continue
      const half = Math.round(total / 2)
      out.push({
        key: `pequenos:${cat}:${ref}`, rule: 7,
        title: `Muitos gastos pequenos em ${categoryName(cat)}`,
        found: `${list.length} compras de até R$ 30 em ${monthLabel(ref).toLowerCase()}, somando ${brl(total)}.`,
        action: 'Defina um valor por semana para esses gastos, ou planeje as compras de uma vez.',
        monthly: half, yearly: half * 12,
        math: `Simulação: cortando metade dessas compras, ${brl(total)} ÷ 2 = ${brl(half)} por mês × 12 = ${brl(half * 12)} por ano.`,
        evidence: list.map((i) => i.id), target: { type: 'category', id: cat }, baseline: total, impact: half * 12,
      })
    }
  }

  // 8. Conta de consumo fora do padrão
  for (const r of recurring) {
    if (!utilityKeys.has(r.key) || r.items.length < 3) continue
    const prev = median(r.items.slice(-4, -1).map((i) => i.cents))
    const diff = r.latest - prev
    if (diff < 2000 || r.latest < prev * 1.25) continue
    out.push({
      key: `consumo:${r.key}:${r.latest}`, rule: 8,
      title: `${displayName(r.description)} veio mais alta`,
      found: `Última conta: ${brl(r.latest)}. O normal tem sido ${brl(prev)} (+${Math.round((diff / prev) * 100)}%).`,
      action: 'Confira a leitura e o consumo; procure vazamento ou aparelho ligado à toa. Na internet/telefone, veja se o plano mudou.',
      monthly: diff, yearly: diff * 12,
      math: `Voltando ao normal: ${brl(r.latest)} − ${brl(prev)} = ${brl(diff)} por mês × 12 = ${brl(diff * 12)} por ano.`,
      evidence: r.items.slice(-4).map((i) => i.id), target: { type: 'merchant', key: r.key }, baseline: r.latest, impact: diff * 12,
    })
  }

  // 9. Peso das parcelas futuras na renda (só "Meu")
  if (input.incomeByMonth && input.installmentsNextMonth) {
    const inc = last3.map((m) => input.incomeByMonth?.get(m) ?? 0).filter((v) => v > 0)
    if (inc.length > 0) {
      const avg = Math.round(inc.reduce((s, v) => s + v, 0) / inc.length)
      const pct = (input.installmentsNextMonth / avg) * 100
      if (pct >= 30) {
        out.push({
          key: `parcelas:${monthOf(today)}`, rule: 9,
          title: 'Parcelas pesando na renda',
          found: `No mês que vem, ${brl(input.installmentsNextMonth)} já estão comprometidos com parcelas: ${Math.round(pct)}% da sua renda média (${brl(avg)}).`,
          action: 'Evite novas compras parceladas até essa fatia baixar. Veja em Planejamento quando cada parcelamento termina.',
          monthly: null, yearly: null,
          math: 'Não há como estimar economia: é um alerta para não comprometer mais a renda.',
          evidence: [], target: { type: 'none' }, baseline: null, impact: 0,
        })
      }
    }
  }

  return out.sort((a, b) => b.impact - a.impact)
}
