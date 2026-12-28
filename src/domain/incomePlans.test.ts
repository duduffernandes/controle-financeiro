import { describe, expect, it } from 'vitest'
import { expectedIncomeEvents, receivedPlans, suggestIncomePlans, type IncomePlan } from './incomePlans'

const inc = (date: string, amountCents: number, description = 'REMUNERACAO/SALARIO') => ({ date, amountCents, description })
const plan = (p: Partial<IncomePlan>): IncomePlan => ({ id: 'p1', description: 'Salário', amountCents: 500000, varies: false, day: 5, archived: false, ...p })

describe('sugestão de entradas previstas', () => {
  it('mesma origem em 2 meses vira sugestão com o valor mais recente', () => {
    const s = suggestIncomePlans([inc('2026-11-05', 500000), inc('2026-12-05', 510000)], [], new Set())
    expect(s).toEqual([{ key: 'income:remuneracao salario|5', description: 'REMUNERACAO/SALARIO', day: 5, amountCents: 510000, varies: false }])
  })
  it('diferença acima de 5% marca "varia"; um mês só não sugere; abaixo de R$ 50 não sugere', () => {
    expect(suggestIncomePlans([inc('2026-11-05', 400000), inc('2026-12-06', 500000)], [], new Set())[0]?.varies).toBe(true)
    expect(suggestIncomePlans([inc('2026-12-05', 500000), inc('2026-12-20', 500000)], [], new Set())).toEqual([])
    expect(suggestIncomePlans([inc('2026-11-05', 3000, 'REND PAGO'), inc('2026-12-05', 3000, 'REND PAGO')], [], new Set())).toEqual([])
  })
  it('dias 13 e 15 viram uma; 13 e 30 viram duas', () => {
    const near = suggestIncomePlans([inc('2026-11-13', 100000, 'PIX FULANO'), inc('2026-12-15', 100000, 'PIX FULANO')], [], new Set())
    expect(near.map((s) => s.day)).toEqual([15])
    const far = suggestIncomePlans([
      inc('2026-11-13', 100000, 'PIX FULANO'), inc('2026-12-13', 100000, 'PIX FULANO'),
      inc('2026-11-30', 200000, 'PIX FULANO'), inc('2026-12-30', 200000, 'PIX FULANO'),
    ], [], new Set())
    expect(far.map((s) => s.day).sort()).toEqual([13, 30])
  })
  it('dispensada não volta; já cadastrada (mesmo nome e dia perto) não sugere', () => {
    const rows = [inc('2026-11-05', 500000), inc('2026-12-05', 500000)]
    expect(suggestIncomePlans(rows, [], new Set(['income:remuneracao salario|5']))).toEqual([])
    expect(suggestIncomePlans(rows, [plan({ description: 'REMUNERACAO SALARIO', day: 6 })], new Set())).toEqual([])
  })
})

describe('entrada recebida e eventos futuros', () => {
  it('conta como recebida a entrada até 7 dias antes ou depois, com o valor mais próximo, uma vez só', () => {
    const plans = [plan({ id: 'a', day: 5, amountCents: 500000 }), plan({ id: 'b', day: 6, amountCents: 100000, description: 'Freela' })]
    const got = receivedPlans(plans, [inc('2026-12-02', 98000, 'PIX X')], '2026-12')
    expect([...got]).toEqual(['b'])
    expect([...receivedPlans(plans, [inc('2026-12-20', 500000)], '2026-12')]).toEqual([])
  })
  it('eventos: só as não recebidas, de hoje em diante; dia 31 em fevereiro vira 28', () => {
    const plans = [plan({ id: 'a', day: 31, amountCents: 100000, description: 'Aluguel recebido' }), plan({ id: 'b', day: 2, archived: true })]
    expect(expectedIncomeEvents(plans, [], '2027-02-10', '2027-03-05')).toEqual([{ date: '2027-02-28', amountCents: 100000, title: 'Aluguel recebido' }])
    const p = [plan({ id: 'a', day: 5 })]
    expect(expectedIncomeEvents(p, [inc('2026-12-04', 500000)], '2026-12-04', '2026-12-31')).toEqual([])
    expect(expectedIncomeEvents(p, [], '2026-12-06', '2027-01-10')).toEqual([{ date: '2027-01-05', amountCents: 500000, title: 'Salário' }])
  })
})

describe('sugestão já cadastrada com outro nome', () => {
  it('entrada renomeada ("Salário") com dia perto e valor parecido não volta a ser sugerida', () => {
    const rows = [inc('2026-11-05', 500000), inc('2026-12-05', 500000)]
    expect(suggestIncomePlans(rows, [plan({ description: 'Salário', day: 5, amountCents: 520000 })], new Set())).toEqual([])
    expect(suggestIncomePlans(rows, [plan({ description: 'Aluguel', day: 5, amountCents: 90000 })], new Set())).toHaveLength(1)
  })
})
