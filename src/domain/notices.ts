/** Central de avisos (sino): calculada no aparelho com os dados que a pessoa já vê. Pura. */
import type { Shortfall } from './cashflow'
import type { ImportReminder } from './importReminders'
import type { Upcoming } from './dashboard'
import type { IsoDate } from '../lib/dates'
import type { Cents } from '../lib/money'

/** Tipos de aviso (nomeados: a pessoa pode desligar um tipo em Ajustes). */
export const NOTICE_TYPES = [
  { key: 'shortfall', label: 'Saldo que pode não cobrir' },
  { key: 'bill', label: 'Contas atrasadas ou que vencem hoje' },
  { key: 'invoice', label: 'Faturas atrasadas ou fechadas' },
  { key: 'budget', label: 'Orçamento perto ou acima do limite' },
  { key: 'import', label: 'Lembrete de importar arquivo' },
  { key: 'review', label: 'Lançamentos a revisar' },
  { key: 'dispute', label: 'Gasto da casa contestado' },
  { key: 'installment', label: 'Compras parceladas que terminam' },
  { key: 'receivable', label: 'Mandar o resumo do “A receber”' },
  { key: 'income', label: 'Entradas que se repetem ou que pararam' },
] as const
export type NoticeType = (typeof NOTICE_TYPES)[number]['key']

export interface Notice {
  key: string; type: NoticeType; tone: 'danger' | 'risk' | 'good'; title: string; href: string
  /** Só no aparelho (nunca no push): quanto falta para cobrir */
  missing?: Cents
  /** Só no aparelho: quanto passa a sobrar por mês (parcelas que terminam) */
  freed?: Cents
}

/** Chave de "visto": vale só no mês em que a pessoa viu (se o problema continua, volta no mês seguinte). */
export const seenKey = (n: Notice, today: string) => `${n.key}|${today.slice(0, 7)}`

/** Avisos a mostrar (sem os tipos desligados) e os novos (ainda não vistos neste mês). */
export function visibleNotices(all: Notice[], muted: ReadonlySet<string>, seen: ReadonlySet<string>, today: string) {
  const shown = all.filter((n) => !muted.has(n.type))
  return { all: shown, fresh: shown.filter((n) => !seen.has(seenKey(n, today))) }
}

export function buildNotices(p: {
  upcoming: Upcoming[]
  budgets: { id: string; name: string; level: 'ok' | 'warn' | 'over'; pct: number }[]
  toReview: number
  closedInvoices: { cardName: string; due: IsoDate; amount: Cents }[]
  /** O saldo da conta não cobre algo nos próximos dias (cashflow) */
  shortfall?: Shortfall | null
  /** Fatura que fechou sem importar; extrato parado há mais de 7 dias */
  imports?: ImportReminder[]
  /** Gastos da casa que EU paguei e o outro contestou (ainda sem "resolvido") */
  disputes?: { transactionId: string; description: string; by: string }[]
  /** Compras parceladas cuja última parcela é deste mês (`installmentEndingsIn`) e o nome do mês seguinte */
  installmentEnd?: { month: string; count: number; freedCents: Cents; nextMonthName: string } | null
  /** "A receber": mês que fechou, quem ainda deve e o dia de hoje (o aviso vale do dia 1º ao 5) */
  receivable?: { month: string; monthName: string; names: string[]; day: number } | null
  /** Entradas cadastradas que pararam e quantas se repetem sem estar cadastradas */
  incomes?: { stopped: { id: string; description: string }[]; suggested: number; month: string } | null
}): Notice[] {
  const danger: Notice[] = []
  if (p.shortfall) {
    const [, m, d] = p.shortfall.date.split('-')
    danger.push({ key: 'shortfall', type: 'shortfall', tone: 'danger', title: `O saldo pode não cobrir: ${p.shortfall.title} em ${d}/${m}`, href: '/planejar?aba=entradas', missing: p.shortfall.missing })
  }
  const risk: Notice[] = []
  const linkOf = (u: Upcoming) => (u.kind === 'bill' ? '/planejar?aba=contas' : '/contas')
  const typeOf = (u: Upcoming): NoticeType => (u.kind === 'bill' ? 'bill' : 'invoice')
  // Faturas atrasadas do mesmo cartão viram um aviso só (com a quantidade)
  const lateInvoices = new Map<string, Upcoming[]>()
  for (const u of p.upcoming) {
    if (u.state === 'overdue' && u.kind !== 'bill') {
      const card = u.title.replace(/^Fatura /, '')
      lateInvoices.set(card, [...(lateInvoices.get(card) ?? []), u])
    } else if (u.state === 'overdue') danger.push({ key: u.key, type: typeOf(u), tone: 'danger', title: `Conta atrasada: ${u.title}`, href: linkOf(u) })
    else if (u.state === 'today') risk.push({ key: u.key, type: typeOf(u), tone: 'risk', title: `Vence hoje: ${u.title}`, href: linkOf(u) })
  }
  for (const [card, list] of lateInvoices) {
    const first = list[0]
    if (!first) continue
    const n = list.reduce((s, u) => s + (u.count ?? 1), 0)
    danger.push({ key: first.key, type: 'invoice', tone: 'danger', title: n === 1 ? `Fatura atrasada: ${card}` : `${n} faturas atrasadas: ${card}`, href: '/contas' })
  }
  for (const b of p.budgets) if (b.level === 'over') danger.push({ key: `budget:${b.id}`, type: 'budget', tone: 'danger', title: `Orçamento estourado: ${b.name}`, href: '/planejar?aba=orcamento' })
  for (const i of p.closedInvoices) risk.push({ key: `closed:${i.cardName}|${i.due}`, type: 'invoice', tone: 'risk', title: `Fatura fechada para pagar: ${i.cardName}`, href: '/contas' })
  for (const b of p.budgets) if (b.level === 'warn') risk.push({ key: `budget:${b.id}`, type: 'budget', tone: 'risk', title: `Orçamento em ${Math.round(b.pct)}%: ${b.name}`, href: '/planejar?aba=orcamento' })
  for (const i of p.imports ?? []) {
    const [, m, d] = i.since.split('-')
    risk.push({ key: i.key, type: 'import', tone: 'risk', href: '/importar',
      title: i.kind === 'card' ? `A fatura do cartão ${i.name} fechou: hora de importar` : `Hora de importar o extrato: ${i.name} (o último foi em ${d}/${m})` })
  }
  for (const d of p.disputes ?? []) {
    risk.push({ key: `dispute:${d.transactionId}`, type: 'dispute', tone: 'risk', title: `${d.by} contestou: ${d.description}`, href: `/casa?aba=lancamentos&gasto=${d.transactionId}` })
  }
  const rc = p.receivable
  if (rc && rc.names.length > 0 && rc.day >= 1 && rc.day <= 5) {
    const names = rc.names.length === 1 ? rc.names[0] : `${rc.names.slice(0, -1).join(', ')} e ${rc.names[rc.names.length - 1] ?? ''}`
    risk.push({ key: `receivable:${rc.month}`, type: 'receivable', tone: 'risk', href: `/casa?aba=receber&mes=${rc.month}`,
      title: `${rc.monthName.charAt(0).toUpperCase()}${rc.monthName.slice(1)} fechou: mande o resumo para ${names ?? ''}` })
  }
  if (p.toReview > 0) risk.push({ key: 'review', type: 'review', tone: 'risk', title: `${p.toReview} ${p.toReview === 1 ? 'lançamento' : 'lançamentos'} a revisar`, href: '/lancamentos?revisar=1' })
  for (const x of p.incomes?.stopped ?? []) {
    risk.push({ key: `income-stopped:${x.id.slice(0, 8)}|${p.incomes?.month ?? ''}`, type: 'income', tone: 'risk', href: '/planejar?aba=entradas',
      title: `${x.description} não entrou nos últimos 2 meses. Parou?` })
  }
  const good: Notice[] = []
  const sg = p.incomes?.suggested ?? 0
  if (sg > 0) {
    good.push({ key: `income-suggested:${p.incomes?.month ?? ''}`, type: 'income', tone: 'good', href: '/planejar?aba=entradas',
      title: `${sg} ${sg === 1 ? 'entrada se repete' : 'entradas se repetem'} todo mês: cadastre em Entradas previstas` })
  }
  const ie = p.installmentEnd
  if (ie && ie.count > 0) {
    good.push({ key: `installment-end:${ie.month}`, type: 'installment', tone: 'good', href: '/lancamentos?parcelados=1',
      title: `${ie.count} ${ie.count === 1 ? 'compra parcelada termina' : 'compras parceladas terminam'} este mês. A partir de ${ie.nextMonthName}`, freed: ie.freedCents })
  }
  return [...danger, ...risk, ...good]
}
