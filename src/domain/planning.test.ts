import { describe, expect, it } from 'vitest'
import {
  invoiceDebt, installmentEndings, budgetPace, monthGrid, goalBadge,
  billState, billsDueThisMonth, nearestGoal, budgetStatus, buildIcs, cardInvoices, invoiceMonthFromDue, futureInstallments, goalProgress,
  invoiceDue, invoiceMonthOf, occurrences, openOccurrences, suggestLimit, type Bill,
} from './planning'
import type { Tx } from './types'

const tx = (p: Partial<Tx>): Tx => ({
  id: Math.random().toString(), ownerId: 'u', kind: 'expense', scope: 'personal', date: '2026-03-01', amountCents: 100,
  accountId: null, cardId: null, transferAccountId: null, direction: null, categoryId: null, description: 'x',
  installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
})
const bill = (p: Partial<Bill>): Bill => ({ id: 'b', firstDue: '2026-01-10', recurrence: 'monthly', endDate: null, amountCents: 10000, onCard: false, archived: false, ...p })

describe('orçamento', () => {
  it('avisos em 80% e 100%, e quanto dá por dia até o fim do mês', () => {
    expect(budgetStatus(79000, 100000, '2026-04', '2026-05-01').level).toBe('ok')
    expect(budgetStatus(80000, 100000, '2026-04', '2026-05-01')).toMatchObject({ level: 'warn', perDay: null })
    expect(budgetStatus(100000, 100000, '2026-04', '2026-05-01').level).toBe('over')
    // 21 de abril: faltam 10 dias contando hoje; sobram 300,00 → 30,00 por dia
    expect(budgetStatus(70000, 100000, '2026-04', '2026-04-21')).toMatchObject({ perDay: 3000, remaining: 30000 })
    // Fevereiro, dia 28: 1 dia
    expect(budgetStatus(0, 5000, '2026-02', '2026-02-28').perDay).toBe(5000)
    expect(budgetStatus(120000, 100000, '2026-04', '2026-04-21').perDay).toBe(0)
  })
  it('limite sugerido pela média dos meses com dados, arredondado para cima em R$ 10', () => {
    const monthly = new Map([['2026-01', 40000], ['2026-03', 45500]])
    expect(suggestLimit(monthly, '2026-04', new Set(['2026-01', '2026-03']))).toBe(43000) // média 427,50 → 430
    expect(suggestLimit(new Map(), '2026-04', new Set())).toBeNull()
  })
})

describe('contas a pagar', () => {
  it('mensal no dia 31 cai no último dia de fevereiro; anual; fim', () => {
    expect(occurrences(bill({ firstDue: '2026-01-31' }), '2026-01-01', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
    expect(occurrences(bill({ firstDue: '2026-03-15', recurrence: 'yearly' }), '2026-01-01', '2028-12-31')).toEqual(['2026-03-15', '2027-03-15', '2028-03-15'])
    expect(occurrences(bill({ endDate: '2026-02-10' }), '2026-01-01', '2026-12-31')).toEqual(['2026-01-10', '2026-02-10'])
    expect(occurrences(bill({ recurrence: 'none' }), '2026-01-01', '2026-12-31')).toEqual(['2026-01-10'])
    expect(occurrences(bill({ firstDue: '2025-12-10' }), '2026-01-01', '2026-01-31')).toEqual(['2026-01-10']) // virada de ano
  })
  it('estados: a vencer, vence hoje, atrasada, paga', () => {
    expect(billState('2026-04-10', false, '2026-04-09')).toBe('upcoming')
    expect(billState('2026-04-10', false, '2026-04-10')).toBe('today')
    expect(billState('2026-04-10', false, '2026-04-11')).toBe('overdue')
    expect(billState('2026-04-10', true, '2026-04-11')).toBe('paid')
  })
  it('a pagar até o fim do mês inclui atrasadas e não conta duas vezes a paga no cartão', () => {
    const bills = [bill({ id: 'luz' }), bill({ id: 'stream', onCard: true, amountCents: 3990 }), bill({ id: 'iptu', recurrence: 'none', firstDue: '2026-05-05', amountCents: 50000 })]
    const paid = new Set(['luz|2026-03-10'])
    // Hoje 15/04: luz de abril (10/04) atrasada + nada de março (paga); IPTU é em maio
    expect(openOccurrences(bills, paid, '2026-04-15').filter((o) => o.billId === 'luz').map((o) => [o.due, o.state]))
      .toEqual([['2026-01-10', 'overdue'], ['2026-02-10', 'overdue'], ['2026-04-10', 'overdue']])
    expect(billsDueThisMonth([bill({ id: 'luz', firstDue: '2026-04-10' }), bills[1] as Bill], new Set(), '2026-04-15')).toBe(10000)
  })
})

describe('faturas', () => {
  it('dívida do cartão = o que falta pagar das faturas fechadas e da aberta (não as futuras)', () => {
    const itau = { id: 'm', closingDay: 31, dueDay: 7 }
    const txs = [
      tx({ cardId: 'm', date: '2026-11-10', amountCents: 20000, invoiceDue: '2026-12-07' }),
      tx({ cardId: 'm', accountId: 'a', kind: 'card_payment', date: '2026-12-07', amountCents: 20000, invoiceDue: '2026-12-07' }),
      // pagamento de fatura não importada: não abate nada
      tx({ cardId: 'm', accountId: 'a', kind: 'card_payment', date: '2026-11-09', amountCents: 90000, invoiceDue: '2026-11-07' }),
      // fatura aberta (vence 07/01), com uma compra datada em novembro
      tx({ cardId: 'm', date: '2026-11-29', amountCents: 3000, invoiceDue: '2027-01-07' }),
      tx({ cardId: 'm', date: '2026-12-20', amountCents: 7000, invoiceDue: '2027-01-07' }),
      // parcela da fatura de fevereiro: futura
      tx({ cardId: 'm', date: '2027-01-20', amountCents: 4000, invoiceDue: '2027-02-07' }),
    ]
    expect(invoiceDebt(txs, itau, '2026-12-28')).toBe(10000)
  })
  const card = { id: 'c', closingDay: 3, dueDay: 10 }
  it('compra no dia do fechamento entra na fatura que fecha; depois vai para a próxima', () => {
    expect(invoiceMonthOf('2026-03-03', 3)).toBe('2026-03')
    expect(invoiceMonthOf('2026-03-04', 3)).toBe('2026-04')
    expect(invoiceMonthOf('2026-12-20', 3)).toBe('2027-01')
    expect(invoiceDue('2026-03', 3, 10)).toBe('2026-03-10')
    expect(invoiceDue('2026-03', 25, 5)).toBe('2026-04-05')
  })
  it('aberta, fechada, paga e futuras (parcelas)', () => {
    const txs = [
      tx({ cardId: 'c', date: '2026-02-20', amountCents: 30000 }), // fatura de março
      tx({ cardId: 'c', date: '2026-03-10', amountCents: 20000 }), // fatura de abril
      tx({ cardId: 'c', date: '2026-03-12', amountCents: 5000, kind: 'refund' }),
      tx({ cardId: 'c', date: '2026-04-10', amountCents: 10000, installmentNumber: 2, installmentTotal: 2 }), // maio
      tx({ cardId: 'c', accountId: 'a', date: '2026-03-09', amountCents: 30000, kind: 'card_payment' }),
    ]
    const inv = cardInvoices(txs, card, '2026-03-20')
    expect(inv.map((i) => [i.month, i.total, i.paid, i.state])).toEqual([
      ['2026-03', 30000, 30000, 'paid'],
      ['2026-04', 15000, 0, 'open'],
      ['2026-05', 10000, 0, 'future'],
    ])
    // Depois do fechamento de abril sem pagar: fechada
    expect(cardInvoices(txs, card, '2026-04-05').find((i) => i.month === '2026-04')?.state).toBe('closed')
  })
  it('fatura pelo vencimento informado pelo banco', () => {
    expect(invoiceMonthFromDue('2026-12-07', 31, 7)).toBe('2026-11')
    expect(invoiceMonthFromDue('2026-12-20', 5, 20)).toBe('2026-12')
  })
  it('compra com vencimento vai para aquela fatura; pagamento dirigido paga só a sua fatura', () => {
    const itau = { id: 'm', closingDay: 31, dueDay: 7 }
    const txs = [
      // parcela 11/12 de compra antiga, mas cobrada na fatura que vence em 07/12/2026
      tx({ cardId: 'm', date: '2025-12-08', amountCents: 14321, invoiceDue: '2026-12-07' }),
      tx({ cardId: 'm', date: '2026-11-20', amountCents: 50000, invoiceDue: '2026-12-07' }),
      tx({ cardId: 'm', date: '2026-12-20', amountCents: 10000, invoiceDue: '2027-01-07' }),
      // pagamento da fatura anterior (não importada): não pode pagar outra
      tx({ cardId: 'm', accountId: 'a', kind: 'card_payment', date: '2026-11-09', amountCents: 811111, invoiceDue: '2026-11-07' }),
      // pagamento exato da fatura de 07/12
      tx({ cardId: 'm', accountId: 'a', kind: 'card_payment', date: '2026-12-07', amountCents: 64321, invoiceDue: '2026-12-07' }),
    ]
    expect(cardInvoices(txs, itau, '2026-12-28').map((i) => [i.month, i.total, i.paid, i.state])).toEqual([
      ['2026-11', 64321, 64321, 'paid'],
      ['2026-12', 10000, 0, 'open'],
    ])
  })
})

describe('parcelas futuras', () => {
  it('usa as parcelas lançadas e projeta as que faltam de uma "3/10" importada, sem duplicar', () => {
    const txs = [
      // Lançada à mão em 3x: todas existem
      tx({ description: 'Geladeira', date: '2026-04-05', amountCents: 100000, installmentNumber: 1, installmentTotal: 3, cardId: 'c' }),
      tx({ description: 'Geladeira', date: '2026-05-05', amountCents: 100000, installmentNumber: 2, installmentTotal: 3, cardId: 'c' }),
      tx({ description: 'Geladeira', date: '2026-06-05', amountCents: 100000, installmentNumber: 3, installmentTotal: 3, cardId: 'c' }),
      // Importada: só a 3/10 de abril
      tx({ description: 'LOJA X PARC 03/10', date: '2026-04-10', amountCents: 8990, installmentNumber: 3, installmentTotal: 10, cardId: 'c' }),
      // E a 4/10 real importada em maio: não pode contar duas vezes
      tx({ description: 'LOJA X PARC 04/10', date: '2026-05-10', amountCents: 8990, installmentNumber: 4, installmentTotal: 10, cardId: 'c' }),
    ]
    const r = futureInstallments(txs, '2026-04-20')
    expect(r.byMonth.get('2026-05')).toBe(100000 + 8990)
    expect(r.byMonth.get('2026-06')).toBe(100000 + 8990)
    expect(r.byMonth.get('2026-07')).toBe(8990)
    expect(r.byMonth.get('2026-11')).toBe(8990) // 10/10
    expect(r.byMonth.get('2026-12')).toBeUndefined()
    expect(r.plans.map((p) => [p.description, p.remaining, p.lastMonth, p.projected])).toEqual([
      ['Geladeira', 2, '2026-06', false],
      ['LOJA X PARC 04/10', 7, '2026-11', true],
    ])
  })
})

describe('parcelas futuras com o nome escrito diferente em cada fatura', () => {
  it('a parcela do PDF (nome curto) e a do Excel (nome inteiro) são a mesma compra', () => {
    const txs = [
      tx({ description: 'LOJA*EXEMPLOFIC', date: '2026-04-10', amountCents: 5001, installmentNumber: 1, installmentTotal: 3, cardId: 'c' }),
      tx({ description: 'Loja*exemploficticia Cidade Bra', date: '2026-05-10', amountCents: 5000, installmentNumber: 2, installmentTotal: 3, cardId: 'c' }),
    ]
    const r = futureInstallments(txs, '2026-04-20')
    expect(r.byMonth.get('2026-05')).toBe(5000)
    expect(r.byMonth.get('2026-06')).toBe(5000)
    expect(r.plans).toHaveLength(1)
  })
})

describe('metas', () => {
  it('progresso e quanto guardar por mês (contando o mês atual)', () => {
    expect(goalProgress(500000, [100000, 50000, -20000], '2026-12-31', '2026-03-15')).toEqual({
      saved: 130000, pct: 26, missing: 370000, monthsLeft: 10, perMonth: 37000,
    })
    expect(goalProgress(1000, [1500], '2026-01-01', '2026-03-01')).toMatchObject({ missing: 0, perMonth: 0, pct: 100, monthsLeft: 1 })
    expect(goalProgress(1000, [], null, '2026-03-01')).toMatchObject({ perMonth: null, monthsLeft: null })
    // Meta no dia 1º: o mês da meta não dá tempo de guardar (de dez/26 até 01/06/27 são dez–mai = 6 meses)
    expect(goalProgress(60000, [], '2027-06-01', '2026-12-28')).toMatchObject({ monthsLeft: 6, perMonth: 10000 })
    expect(goalProgress(60000, [], '2027-06-15', '2026-12-28')).toMatchObject({ monthsLeft: 7 })
    expect(goalProgress(60000, [], '2027-01-01', '2026-12-28')).toMatchObject({ monthsLeft: 1, perMonth: 60000 })
  })
})

describe('calendário .ics', () => {
  it('evento por conta, repetição, último dia do mês e alerta', () => {
    const ics = buildIcs([
      { id: 'a', description: 'Luz, casa', firstDue: '2026-01-10', recurrence: 'monthly', endDate: null, amountText: 'R$ 200,00' },
      { id: 'b', description: 'Aluguel', firstDue: '2026-01-31', recurrence: 'monthly', endDate: '2026-12-31', amountText: 'R$ 2.500,00' },
      { id: 'c', description: 'IPVA', firstDue: '2026-03-15', recurrence: 'yearly', endDate: null, amountText: 'R$ 1.000,00' },
    ], new Date('2026-01-01T12:00:00Z'))
    expect(ics).toContain('SUMMARY:Vence: Luz\\, casa (R$ 200\\,00)')
    expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=10\r\n')
    expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1;UNTIL=20261231')
    expect(ics).toContain('RRULE:FREQ=YEARLY\r\n')
    expect(ics).toContain('TRIGGER:-PT15H')
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3)
  })
})

describe('meta mais próxima', () => {
  const g = (id: string, target: number, date: string | null, archived = false) => ({ id, name: id, targetCents: target, targetDate: date, archived })
  it('a de data mais próxima, sem concluídas nem arquivadas; sem data, a mais adiantada', () => {
    const contrib = new Map([['viagem', [50000]], ['feita', [10000]], ['reserva', [9000]], ['carro', [1000]]])
    const goals = [g('carro', 100000, '2027-12-01'), g('viagem', 100000, '2027-06-01'), g('feita', 10000, '2027-01-01'), g('velha', 5000, '2027-02-01', true), g('reserva', 10000, null)]
    expect(nearestGoal(goals, contrib, '2026-12-28')?.goal.id).toBe('viagem')
    const noDates = [g('a', 10000, null), g('reserva', 10000, null)]
    expect(nearestGoal(noDates, contrib, '2026-12-28')?.goal.id).toBe('reserva')
    expect(nearestGoal([g('feita', 10000, '2027-01-01')], contrib, '2026-12-28')).toBeNull()
  })
  it('traz o progresso e quanto guardar por mês', () => {
    const r = nearestGoal([g('viagem', 100000, '2027-06-01')], new Map([['viagem', [40000]]]), '2026-12-28')
    expect(r?.progress).toMatchObject({ saved: 40000, missing: 60000, monthsLeft: 6, perMonth: 10000 })
  })
})

describe('fim das parcelas', () => {
  const p = (lastMonth: string, amountCents: number) => ({ key: lastMonth + amountCents, description: 'x', amountCents, remaining: 1, total: 3, lastMonth, projected: false })
  it('agrupa as que terminam em cada um dos próximos 6 meses e soma o que libera', () => {
    const r = installmentEndings([p('2027-01', 10000), p('2027-01', 5000), p('2027-03', 2000), p('2027-09', 1000)], '2026-12-28')
    expect(r).toEqual([{ month: '2027-01', count: 2, freedCents: 15000 }, { month: '2027-03', count: 1, freedCents: 2000 }])
  })
})

describe('ritmo do orçamento', () => {
  it('cor pela parte usada: verde abaixo de 80%, laranja até 100%, vermelho acima', () => {
    expect(budgetPace(7900, 10000, 31, 31).tone).toBe('ok')
    expect(budgetPace(8000, 10000, 31, 31).tone).toBe('warn')
    expect(budgetPace(10000, 10000, 31, 31).tone).toBe('warn')
    expect(budgetPace(10001, 10000, 31, 31).tone).toBe('bad')
  })
  it('a marca de hoje é a parte do mês que já passou', () => {
    expect(budgetPace(0, 10000, 15, 30).todayPct).toBe(50)
    expect(budgetPace(0, 10000, 31, 31).todayPct).toBe(100)
  })
  it('perto do limite considera o ritmo: no ritmo atual passa do limite até o fim do mês', () => {
    // 60% gastos com 1/3 do mês: no ritmo, termina em 180%
    const p = budgetPace(6000, 10000, 10, 30)
    expect(p.tone).toBe('ok')
    expect(p.near).toBe(true)
    expect(p.projected).toBe(18000)
    // 40% gastos com metade do mês: ritmo tranquilo
    expect(budgetPace(4000, 10000, 15, 30).near).toBe(false)
    // já passou: não é "perto", é "passou"
    expect(budgetPace(12000, 10000, 15, 30).near).toBe(false)
    expect(budgetPace(12000, 10000, 15, 30).over).toBe(true)
    // 85% usado é perto mesmo no ritmo certo
    expect(budgetPace(8500, 10000, 28, 30).near).toBe(true)
  })
  it('sem limite não quebra', () => {
    expect(budgetPace(500, 0, 10, 30)).toMatchObject({ pct: 0, tone: 'bad', near: false, over: true })
  })
})

describe('calendário das contas', () => {
  it('semanas começam na segunda; dias de fora do mês ficam vazios', () => {
    // dezembro de 2026 começa numa terça
    const g = monthGrid('2026-12')
    expect(g[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
    expect(g.at(-1)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null])
    expect(g.every((w) => w.length === 7)).toBe(true)
    expect(g.flat().filter(Boolean)).toHaveLength(31)
  })
  it('mês que começa na segunda não tem semana vazia antes', () => {
    // fevereiro de 2027 começa numa segunda
    expect(monthGrid('2027-02')[0]?.[0]).toBe('2027-02-01')
    expect(monthGrid('2027-02')).toHaveLength(4)
  })
})

describe('selo da meta', () => {
  const today = '2026-12-15'
  const c = (date: string, cents: number) => ({ date, cents })
  it('alcançada quando juntou tudo', () => {
    expect(goalBadge(1000_00, [c('2026-10-01', 1000_00)], '2027-06-30', today)).toBe('done')
  })
  it('não começou sem nenhum aporte', () => {
    expect(goalBadge(1000_00, [], '2027-06-30', today)).toBe('not_started')
  })
  it('atrasada quando o prazo passou e falta dinheiro', () => {
    expect(goalBadge(1000_00, [c('2026-01-01', 100_00)], '2026-11-30', today)).toBe('late')
  })
  it('quase lá a partir de 90%', () => {
    expect(goalBadge(1000_00, [c('2026-01-01', 900_00)], null, today)).toBe('almost')
  })
  it('no ritmo quando a média dos 3 últimos meses cobre o que o prazo pede', () => {
    // faltam 600 em 6 meses (dez a mai... jun/27 dia 30 conta) → 100/mês; aportes recentes de 120/mês
    const list = [c('2026-10-05', 120_00), c('2026-11-05', 120_00), c('2026-12-05', 120_00), c('2026-01-01', 40_00)]
    expect(goalBadge(1000_00, list, '2027-05-31', today)).toBe('on_track')
  })
  it('atrasada quando os aportes recentes não alcançam o que o prazo pede', () => {
    const list = [c('2026-03-05', 300_00)]
    expect(goalBadge(1000_00, list, '2027-05-31', today)).toBe('late')
  })
  it('sem prazo e longe do objetivo: sem selo de ritmo', () => {
    expect(goalBadge(1000_00, [c('2026-03-05', 300_00)], null, today)).toBeNull()
  })
})
