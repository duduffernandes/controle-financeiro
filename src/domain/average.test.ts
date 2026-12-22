import { describe, expect, it } from 'vitest'
import { compareMonth, costOf, cutoffDate, type Entry } from './average'

const ME = 'eduardo'
const OTHER = 'camila'
const e = (date: string, cents: number, categoryId: string | null = 'mercado', extra: Partial<Entry> = {}): Entry =>
  ({ date, cents, categoryId, outsideAverage: false, paidBy: null, ...extra })
const months = (...m: string[]) => new Set(m)

describe('meu custo real', () => {
  it('exemplo manual: pessoais R$ 180,00 + casa R$ 385,01 = R$ 565,01', () => {
    const entries: Entry[] = [
      e('2026-03-08', 8000, 'restaurante'), // restaurante pessoal
      e('2026-03-09', 10000, 'lazer'), // parcela 1/3 de R$ 300,00 no cartão
      e('2026-03-05', 40001, 'mercado', { paidBy: ME }),
      e('2026-03-10', 20000, 'moradia', { paidBy: ME }),
      e('2026-03-12', -5000, 'mercado', { paidBy: ME }),
      e('2026-03-15', 12000, 'saude', { paidBy: OTHER }),
      e('2026-03-20', 10000, 'moradia', { paidBy: OTHER }),
    ]
    expect(costOf(entries, ME)).toBe(56501)
    expect(costOf(entries.filter((x) => x.paidBy !== null), OTHER)).toBe(38500) // Camila: só a parte dela da casa
  })
})

describe('comparação com a média', () => {
  it('exemplo manual: mês fechado, média de 3 meses = R$ 1.000,00; abril R$ 1.120,00 = +12%', () => {
    const entries = [e('2026-01-10', 100000), e('2026-02-10', 80000), e('2026-03-10', 120000), e('2026-04-10', 112000)]
    const c = compareMonth({ entries, me: ME, month: '2026-04', today: '2026-05-03', window: 3, dataMonths: months('2026-01', '2026-02', '2026-03', '2026-04') })
    expect(c).toMatchObject({ status: 'ok', mode: 'full', average: 100000, current: 112000, diff: 12000, verdict: 'above', projection: null })
    if (c.status === 'ok') expect(c.pct).toBeCloseTo(12)
  })

  it('mês em andamento: compara até o mesmo dia, nunca mês pela metade contra mês inteiro', () => {
    const entries = [
      e('2026-03-05', 30000), e('2026-03-25', 70000), // março: 300 até dia 15, 1000 no total
      e('2026-04-03', 31000), e('2026-04-20', 9000), // abril (atual, hoje 15): só conta 310
    ]
    const c = compareMonth({ entries, me: ME, month: '2026-04', today: '2026-04-15', window: 3, dataMonths: months('2026-03') })
    expect(c).toMatchObject({ status: 'ok', mode: 'partial', day: 15, current: 31000, average: 30000, verdict: 'within', monthsUsed: ['2026-03'] })
    // Projeção: 310 já gastos + o que costuma vir depois do dia 15 (700) > lançamento futuro conhecido (90)
    if (c.status === 'ok') expect(c.projection).toBe(31000 + 70000)
  })

  it('dia 31 contra fevereiro: usa o último dia de fevereiro', () => {
    expect(cutoffDate('2026-02', 31)).toBe('2026-02-28')
    expect(cutoffDate('2024-02', 31)).toBe('2024-02-29')
    const entries = [e('2026-02-28', 5000), e('2026-03-31', 5000)]
    const c = compareMonth({ entries, me: ME, month: '2026-03', today: '2026-03-31', window: 3, dataMonths: months('2026-02') })
    expect(c).toMatchObject({ status: 'ok', average: 5000, current: 5000, verdict: 'within' })
  })

  it('virada de ano: janeiro compara com novembro e dezembro', () => {
    const entries = [e('2025-11-10', 1000), e('2025-12-10', 3000), e('2026-01-10', 2000)]
    const c = compareMonth({ entries, me: ME, month: '2026-01', today: '2026-02-01', window: 3, dataMonths: months('2025-11', '2025-12', '2026-01') })
    expect(c).toMatchObject({ status: 'ok', monthsUsed: ['2025-12', '2025-11'], average: 2000 })
  })

  it('histórico curto e meses sem dados ficam fora (não contam como zero)', () => {
    const entries = [e('2026-01-10', 100000), e('2026-03-10', 100000), e('2026-04-10', 100000)]
    const c = compareMonth({ entries, me: ME, month: '2026-04', today: '2026-05-01', window: 6, dataMonths: months('2026-01', '2026-03', '2026-04') })
    expect(c).toMatchObject({ status: 'ok', monthsUsed: ['2026-03', '2026-01'], missing: ['2026-02'], average: 100000 })
  })

  it('sem nenhum mês completo: explica em vez de mostrar 0%', () => {
    const c = compareMonth({ entries: [e('2026-04-02', 100)], me: ME, month: '2026-04', today: '2026-04-15', window: 3, dataMonths: months('2026-04') })
    expect(c.status).toBe('no-history')
  })

  it('média zero', () => {
    const c = compareMonth({ entries: [e('2026-04-02', 100)], me: ME, month: '2026-04', today: '2026-05-01', window: 3, dataMonths: months('2026-03') })
    expect(c).toMatchObject({ status: 'ok', average: 0, pct: null, verdict: 'above' })
  })

  it('"fora da média" sai da comparação mas segue no total; estorno reduz a categoria', () => {
    const entries = [
      e('2026-03-10', 50000),
      e('2026-04-10', 50000), e('2026-04-11', 300000, 'viagem', { outsideAverage: true }), e('2026-04-12', -5000),
    ]
    const c = compareMonth({ entries, me: ME, month: '2026-04', today: '2026-05-01', window: 3, dataMonths: months('2026-03') })
    expect(c).toMatchObject({ status: 'ok', current: 45000, currentWithOutside: 345000, verdict: 'below' })
  })

  it('o que puxou para cima e para baixo', () => {
    const entries = [
      e('2026-03-01', 10000, 'mercado'), e('2026-03-02', 10000, 'lazer'), e('2026-03-03', 5000, 'pets'),
      e('2026-04-01', 20000, 'mercado'), e('2026-04-02', 2000, 'lazer'), e('2026-04-03', 5000, 'pets'),
    ]
    const c = compareMonth({ entries, me: ME, month: '2026-04', today: '2026-05-01', window: 3, dataMonths: months('2026-03') })
    if (c.status !== 'ok') throw new Error('esperava ok')
    expect(c.up.map((d) => [d.categoryId, d.diff])).toEqual([['mercado', 10000]])
    expect(c.down.map((d) => [d.categoryId, d.diff])).toEqual([['lazer', -8000]])
  })

  it('mês futuro', () => {
    expect(compareMonth({ entries: [], me: ME, month: '2026-06', today: '2026-05-01', window: 3, dataMonths: months() }).status).toBe('future')
  })
})
