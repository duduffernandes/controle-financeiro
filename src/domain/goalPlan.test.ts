import { describe, expect, it } from 'vitest'
import { savingCapacity, splitForGoals } from './goalPlan'

describe('quanto sobra por mês', () => {
  const today = '2026-12-29'
  const costByMonth = new Map([['2026-09', 500000], ['2026-10', 600000], ['2026-11', 700000], ['2026-12', 100000]])
  const incomeByMonth = new Map([['2026-09', 900000], ['2026-10', 900000], ['2026-11', 900000], ['2026-12', 900000]])
  const dataMonths = new Set(['2026-09', '2026-10', '2026-11', '2026-12'])

  it('entradas previstas menos o custo médio dos últimos 3 meses completos (o mês atual fica fora)', () => {
    expect(savingCapacity({ plannedIncome: 1000000, incomeByMonth, costByMonth, dataMonths, today })).toEqual({
      income: 1000000, incomeSource: 'planned', cost: 600000, months: ['2026-09', '2026-10', '2026-11'], free: 400000,
    })
  })
  it('sem entradas previstas, usa a média das entradas dos mesmos meses', () => {
    expect(savingCapacity({ plannedIncome: null, incomeByMonth, costByMonth, dataMonths, today })).toMatchObject({ income: 900000, incomeSource: 'average', free: 300000 })
  })
  it('meses sem dados ficam fora; sem nenhum mês completo não há conta', () => {
    const r = savingCapacity({ plannedIncome: 1000000, incomeByMonth, costByMonth, dataMonths: new Set(['2026-11', '2026-12']), today })
    expect(r).toMatchObject({ cost: 700000, months: ['2026-11'], free: 300000 })
    expect(savingCapacity({ plannedIncome: 1000000, incomeByMonth, costByMonth, dataMonths: new Set(['2026-12']), today })).toBeNull()
  })
})

describe('dividir a sobra entre as metas', () => {
  it('cabe: metas com prazo recebem o que pedem; o resto vai para as sem prazo (múltiplos de R$ 10)', () => {
    const r = splitForGoals(400000, [
      { id: 'viagem', perMonth: 150000, missing: 900000 },
      { id: 'carro', perMonth: 50000, missing: 600000 },
      { id: 'reserva', perMonth: null, missing: 2000000 },
      { id: 'tv', perMonth: null, missing: 3000 },
    ])
    expect(r.shortfall).toBe(0)
    expect(Object.fromEntries(r.rows.map((x) => [x.id, x.suggested]))).toEqual({ viagem: 150000, carro: 50000, reserva: 197000, tv: 3000 })
    expect(r.leftover).toBe(0)
  })
  it('não cabe: divide pelo peso de cada prazo e diz quanto falta por mês', () => {
    const r = splitForGoals(100000, [
      { id: 'viagem', perMonth: 150000, missing: 900000 },
      { id: 'carro', perMonth: 50000, missing: 600000 },
      { id: 'reserva', perMonth: null, missing: 2000000 },
    ])
    expect(Object.fromEntries(r.rows.map((x) => [x.id, x.suggested]))).toEqual({ viagem: 75000, carro: 25000, reserva: 0 })
    expect(r.shortfall).toBe(100000)
  })
  it('sem sobra: nada a sugerir', () => {
    const r = splitForGoals(-5000, [{ id: 'a', perMonth: 10000, missing: 50000 }])
    expect(r.rows[0]?.suggested).toBe(0)
    expect(r.shortfall).toBe(10000)
  })
  it('só metas sem prazo: o que sobra fica livre quando elas já estão completas', () => {
    const r = splitForGoals(50000, [{ id: 'a', perMonth: null, missing: 0 }])
    expect(r.rows).toEqual([{ id: 'a', suggested: 0, needed: null }])
    expect(r.leftover).toBe(50000)
  })
})
