/** Central de avisos (sino): calculada no aparelho com os dados que a pessoa já vê. Pura. */
import type { Shortfall } from './cashflow'
import type { ImportReminder } from './importReminders'
import type { Upcoming } from './dashboard'
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'

export interface Notice { key: string; tone: 'danger' | 'risk'; title: string; href: string }

export function buildNotices(p: {
  upcoming: Upcoming[]
  budgets: { id: string; name: string; level: 'ok' | 'warn' | 'over'; pct: number }[]
  toReview: number
  closedInvoices: { cardName: string; due: IsoDate; amount: Cents }[]
  /** O saldo da conta não cobre algo nos próximos dias (cashflow) */
  shortfall?: Shortfall | null
  /** Fatura que fechou sem importar; extrato parado há mais de 7 dias */
  imports?: ImportReminder[]
}): Notice[] {
  const danger: Notice[] = []
  if (p.shortfall) {
    const [, m, d] = p.shortfall.date.split('-')
    danger.push({ key: 'shortfall', tone: 'danger', title: `O saldo pode não cobrir: ${p.shortfall.title} em ${d}/${m}`, href: '/planejar?aba=entradas' })
  }
  const risk: Notice[] = []
  const linkOf = (u: Upcoming) => (u.kind === 'bill' ? '/planejar?aba=contas' : '/contas')
  // Faturas atrasadas do mesmo cartão viram um aviso só (com a quantidade)
  const lateInvoices = new Map<string, Upcoming[]>()
  for (const u of p.upcoming) {
    if (u.state === 'overdue' && u.kind !== 'bill') {
      const card = u.title.replace(/^Fatura /, '')
      lateInvoices.set(card, [...(lateInvoices.get(card) ?? []), u])
    } else if (u.state === 'overdue') danger.push({ key: u.key, tone: 'danger', title: `Conta atrasada: ${u.title}`, href: linkOf(u) })
    else if (u.state === 'today') risk.push({ key: u.key, tone: 'risk', title: `Vence hoje: ${u.title}`, href: linkOf(u) })
  }
  for (const [card, list] of lateInvoices) {
    const first = list[0]
    if (!first) continue
    const n = list.reduce((s, u) => s + (u.count ?? 1), 0)
    danger.push({ key: first.key, tone: 'danger', title: n === 1 ? `Fatura atrasada: ${card}` : `${n} faturas atrasadas: ${card}`, href: '/contas' })
  }
  for (const b of p.budgets) if (b.level === 'over') danger.push({ key: `budget:${b.id}`, tone: 'danger', title: `Orçamento estourado: ${b.name}`, href: '/planejar?aba=orcamento' })
  for (const i of p.closedInvoices) risk.push({ key: `closed:${i.cardName}|${i.due}`, tone: 'risk', title: `Fatura fechada para pagar: ${i.cardName}`, href: '/contas' })
  for (const b of p.budgets) if (b.level === 'warn') risk.push({ key: `budget:${b.id}`, tone: 'risk', title: `Orçamento em ${Math.round(b.pct)}%: ${b.name}`, href: '/planejar?aba=orcamento' })
  for (const i of p.imports ?? []) {
    const [, m, d] = i.since.split('-')
    risk.push({ key: i.key, tone: 'risk', href: '/importar',
      title: i.kind === 'card' ? `A fatura do cartão ${i.name} fechou: hora de importar` : `Hora de importar o extrato: ${i.name} (o último foi em ${d}/${m})` })
  }
  if (p.toReview > 0) risk.push({ key: 'review', tone: 'risk', title: `${p.toReview} ${p.toReview === 1 ? 'lançamento' : 'lançamentos'} a revisar`, href: '/lancamentos?revisar=1' })
  return [...danger, ...risk]
}
