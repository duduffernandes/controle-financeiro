import { formatCents, type Cents } from '../lib/money'
import { monthOf, type YearMonth } from '../lib/months'

/**
 * Acerto 50/50 entre os dois membros (a e b).
 * Valor COM SINAL: positivo = b deve a a; negativo = a deve a b.
 * Regra do centavo ímpar: o acerto é (pago por a − pago por b) ÷ 2 truncado em direção a zero,
 * então o centavo que sobra fica sempre com quem pagou mais. É a mesma regra do "meu custo real".
 */
export function settle(paidA: Cents, paidB: Cents): Cents {
  return Math.trunc((paidA - paidB) / 2)
}

export interface SharedExpense { date: string; paidBy: string; cents: Cents }
export interface Pix { fromId: string; toId: string; cents: Cents }
export interface ClosedMonth { month: YearMonth; paid: Record<string, Cents> }

export interface MonthSummary { paidA: Cents; paidB: Cents; total: Cents; owed: Cents }

export function monthSummary(expenses: SharedExpense[], month: YearMonth, a: string, b: string): MonthSummary {
  let paidA = 0
  let paidB = 0
  for (const e of expenses) {
    if (monthOf(e.date) !== month) continue
    if (e.paidBy === a) paidA += e.cents
    else if (e.paidBy === b) paidB += e.cents
  }
  return { paidA, paidB, total: paidA + paidB, owed: settle(paidA, paidB) }
}

/** Minha parte dos gastos da casa (mesma regra do acerto): o que paguei menos o que tenho a receber. */
export function myHouseholdShare(paidByMe: Cents, paidByOther: Cents): Cents {
  return paidByMe - settle(paidByMe, paidByOther)
}

export interface Pending {
  /** Meses fechados, pelos valores da foto do fechamento */
  closed: Cents
  /** Mudanças feitas em meses já fechados (entram agora, sem reescrever o passado) */
  adjustments: Cents
  /** Meses ainda abertos */
  open: Cents
  /** Pix de acerto registrados (já com o sinal que reduz ou aumenta a dívida) */
  pix: Cents
  total: Cents
}

/** Saldo pendente de todo o histórico. Positivo = b deve a a. */
export function pendingBalance(expenses: SharedExpense[], pix: Pix[], closedMonths: ClosedMonth[], a: string, b: string): Pending {
  const months = new Set(expenses.map((e) => monthOf(e.date)))
  for (const c of closedMonths) months.add(c.month)
  const closedBy = new Map(closedMonths.map((c) => [c.month, c]))
  let closed = 0
  let adjustments = 0
  let open = 0
  for (const m of months) {
    const now = monthSummary(expenses, m, a, b).owed
    const snap = closedBy.get(m)
    if (snap) {
      const s = settle(snap.paid[a] ?? 0, snap.paid[b] ?? 0)
      closed += s
      adjustments += now - s
    } else open += now
  }
  let pixNet = 0
  for (const p of pix) {
    if (p.fromId === b && p.toId === a) pixNet -= p.cents
    else if (p.fromId === a && p.toId === b) pixNet += p.cents
  }
  return { closed, adjustments, open, pix: pixNet, total: closed + adjustments + open + pixNet }
}

/** Quem deve a quem, do ponto de vista de quem está lendo. */
export function whoOwes(owed: Cents, a: string, b: string, me: string): { debtor: string; creditor: string; cents: Cents; meOwes: boolean } | null {
  if (owed === 0) return null
  const debtor = owed > 0 ? b : a
  const creditor = owed > 0 ? a : b
  return { debtor, creditor, cents: Math.abs(owed), meOwes: debtor === me }
}

/**
 * Resumo do acerto 50/50 de um mês para mandar ao outro (imagem e texto). Só o que os dois já veem:
 * quanto cada um pagou da casa e quem passa Pix a quem. `owed` > 0 = B deve a A.
 */
export function acertoShare(monthName: string, nameA: string, nameB: string, s: MonthSummary) {
  const title = `Acerto da casa · ${monthName}`
  const items = [{ date: '', label: `${nameA} pagou`, cents: s.paidA }, { date: '', label: `${nameB} pagou`, cents: s.paidB }]
  const [from, to] = s.owed > 0 ? [nameB, nameA] : [nameA, nameB]
  const total = Math.abs(s.owed)
  const last = total === 0 ? 'Ninguém deve nada' : `${from} passa ${formatCents(total)} para ${to}`
  const text = [title, ...items.map((i) => `${i.label} — ${formatCents(i.cents)}`), `Total da casa — ${formatCents(s.total)}`, last].join('\n')
  return { title, items, previous: 0, total, totalLabel: total === 0 ? 'Ninguém deve' : `${from} → ${to}`, text }
}
