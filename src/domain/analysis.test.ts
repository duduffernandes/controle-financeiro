import { describe, expect, it } from 'vitest'
import { categoryStats, flowByMonth, monthEndBalances, monthsBack, topMerchants } from './analysis'
import type { Tx } from './types'

const tx = (p: Partial<Tx>): Tx => ({
  id: Math.random().toString(), ownerId: 'u', kind: 'expense', scope: 'personal', date: '2026-12-10', amountCents: 100,
  accountId: 'cc', cardId: null, transferAccountId: null, direction: null, categoryId: null, description: 'x',
  installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
})
const types = new Map([['cc', 'checking'], ['inv', 'investment']])

describe('meses para trás', () => {
  it('termina no mês pedido, do mais antigo para o mais novo', () => {
    expect(monthsBack('2027-02', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02'])
  })
})

describe('entradas, saídas e sobra por mês', () => {
  const txs = [
    tx({ kind: 'income', date: '2026-11-05', amountCents: 600000 }),
    tx({ date: '2026-11-10', amountCents: 450000 }),
    tx({ kind: 'income', date: '2026-12-05', amountCents: 500000 }),
    tx({ date: '2026-12-08', amountCents: 550000 }),
    tx({ date: '2026-12-31', amountCents: 999 }), // depois de hoje: fica fora
  ]
  const r = flowByMonth(txs, types, ['2026-10', '2026-11', '2026-12'], new Set(['2026-11', '2026-12']), '2026-12-20')
  it('mês sem dados fica em branco (não é zero)', () => {
    expect(r[0]).toEqual({ month: '2026-10', income: null, spending: null, saved: null, savedPct: null })
  })
  it('sobra = entrou − saiu e % guardado do que entrou', () => {
    expect(r[1]).toEqual({ month: '2026-11', income: 600000, spending: 450000, saved: 150000, savedPct: 25 })
  })
  it('faltou: sobra negativa; o mês atual vai só até hoje', () => {
    expect(r[2]).toEqual({ month: '2026-12', income: 500000, spending: 550000, saved: -50000, savedPct: -10 })
  })
  it('sem entrada não há %', () => {
    const s = flowByMonth([tx({ date: '2026-11-10' })], types, ['2026-11'], new Set(['2026-11']), '2026-12-20')
    expect(s[0]?.savedPct).toBeNull()
  })
})

describe('saldo da conta no fim de cada mês', () => {
  const acc = [{ id: 'cc', ownerId: 'u', referenceBalanceCents: 100000, referenceDate: '2026-10-31' }]
  const txs = [tx({ kind: 'income', date: '2026-11-05', amountCents: 50000 }), tx({ date: '2026-12-02', amountCents: 20000 })]
  it('em branco antes do primeiro mês com dados; o mês atual usa o saldo de hoje', () => {
    expect(monthEndBalances(acc, txs, ['2026-10', '2026-11', '2026-12'], '2026-11', '2026-12-20')).toEqual([
      { month: '2026-10', cents: null }, { month: '2026-11', cents: 150000 }, { month: '2026-12', cents: 130000 },
    ])
  })
  it('sem nenhuma importação: tudo em branco', () => {
    expect(monthEndBalances(acc, txs, ['2026-12'], null, '2026-12-20')).toEqual([{ month: '2026-12', cents: null }])
  })
})

describe('estatísticas por categoria', () => {
  const rows = [
    { date: '2026-10-03', cents: 90000, categoryId: 'mer' },
    { date: '2026-11-03', cents: 130000, categoryId: 'mer' },
    { date: '2026-12-03', cents: 115000, categoryId: 'mer' },
    { date: '2026-12-04', cents: 5000, categoryId: 'lazer' },
  ]
  const drivers = [
    { categoryId: 'mer', current: 115000, average: 90000, diff: 25000 },
    { categoryId: 'lazer', current: 5000, average: 0, diff: 5000 },
  ]
  const s = categoryStats(drivers, rows, '2026-12', new Set(['2026-10', '2026-11', '2026-12']), 11)
  it('máximo = maior mês inteiro antes deste; % contra a média; N + 1 meses (N = 11)', () => {
    const mer = s.find((x) => x.id === 'mer')
    expect(mer?.max).toBe(130000)
    expect(mer?.pct).toBe(28)
    expect(mer?.months).toHaveLength(12)
    expect(mer?.months.at(-1)).toEqual({ month: '2026-12', cents: 115000 })
  })
  it('com o "Comparar com: 1 mês": 2 meses no gráfico e o máximo só do mês anterior', () => {
    const one = categoryStats(drivers, rows, '2026-12', new Set(['2026-10', '2026-11', '2026-12']), 1).find((x) => x.id === 'mer')
    expect(one?.months.map((m) => m.month)).toEqual(['2026-11', '2026-12'])
    expect(one?.max).toBe(one?.months[0]?.cents)
  })
  it('categoria sem média: sem % e sem máximo; ordem pelo gasto do mês', () => {
    const lazer = s.find((x) => x.id === 'lazer')
    expect(lazer?.pct).toBeNull()
    expect(lazer?.max).toBeNull()
    expect(s.map((x) => x.id)).toEqual(['mer', 'lazer'])
  })
})

describe('onde mais gastou', () => {
  it('junta pela origem (sem número no fim), soma e conta, só no mês e até a data', () => {
    const rows = [
      { date: '2026-12-02', cents: 30000, categoryId: 'mer', description: 'MERCADO EXEMPLO 01' },
      { date: '2026-12-09', cents: 39000, categoryId: 'mer', description: 'Mercado Exemplo 02' },
      { date: '2026-12-05', cents: 24000, categoryId: 'mer', description: 'Padaria Exemplo' },
      { date: '2026-12-28', cents: 99999, categoryId: 'mer', description: 'Depois de hoje' },
      { date: '2026-11-05', cents: 99999, categoryId: 'mer', description: 'Mês passado' },
      { date: '2026-12-05', cents: 99999, categoryId: 'outra', description: 'Outra categoria' },
    ]
    expect(topMerchants(rows, new Set(['mer']), '2026-12', '2026-12-20', 5)).toEqual([
      { name: 'MERCADO EXEMPLO 01', cents: 69000, count: 2 },
      { name: 'Padaria Exemplo', cents: 24000, count: 1 },
    ])
  })
})
