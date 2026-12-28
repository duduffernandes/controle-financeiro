/** Central de avisos (sino): calculada no aparelho com os dados que a pessoa já vê. Pura. */
import type { Upcoming } from './dashboard'
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'

export interface Notice { key: string; tone: 'danger' | 'risk'; title: string; href: string }

export function buildNotices(p: {
  upcoming: Upcoming[]
  budgets: { id: string; name: string; level: 'ok' | 'warn' | 'over'; pct: number }[]
  toReview: number
  closedInvoices: { cardName: string; due: IsoDate; amount: Cents }[]
}): Notice[] {
  const danger: Notice[] = []
  const risk: Notice[] = []
  const linkOf = (u: Upcoming) => (u.kind === 'bill' ? '/planejar?aba=contas' : '/contas')
  for (const u of p.upcoming) {
    if (u.state === 'overdue') danger.push({ key: u.key, tone: 'danger', title: `${u.kind === 'bill' ? 'Conta atrasada' : 'Fatura atrasada'}: ${u.title.replace(/^Fatura /, '')}`, href: linkOf(u) })
    else if (u.state === 'today') risk.push({ key: u.key, tone: 'risk', title: `Vence hoje: ${u.title}`, href: linkOf(u) })
  }
  for (const b of p.budgets) if (b.level === 'over') danger.push({ key: `budget:${b.id}`, tone: 'danger', title: `Orçamento estourado: ${b.name}`, href: '/planejar' })
  for (const i of p.closedInvoices) risk.push({ key: `closed:${i.cardName}|${i.due}`, tone: 'risk', title: `Fatura fechada para pagar: ${i.cardName}`, href: '/contas' })
  for (const b of p.budgets) if (b.level === 'warn') risk.push({ key: `budget:${b.id}`, tone: 'risk', title: `Orçamento em ${Math.round(b.pct)}%: ${b.name}`, href: '/planejar' })
  if (p.toReview > 0) risk.push({ key: 'review', tone: 'risk', title: `${p.toReview} ${p.toReview === 1 ? 'lançamento' : 'lançamentos'} a revisar`, href: '/lancamentos?revisar=1' })
  return [...danger, ...risk]
}
