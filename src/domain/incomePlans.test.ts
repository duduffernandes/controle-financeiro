import { describe, expect, it } from 'vitest'
import { expectedIncomeEvents, plansFromSuggestions, receivedPlans, stoppedPlans, suggestIncomePlans, type IncomePlan } from './incomePlans'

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

describe('sugestão de entradas: o que fica de fora e o valor (02/01/27)', () => {
  const sal = (date: string, v: number) => inc(date, v)
  it('valor = o do meio dos últimos 3; "varia" se algum dos últimos passa de 5%', () => {
    const s = suggestIncomePlans([sal('2026-09-15', 400000), sal('2026-10-15', 900000), sal('2026-11-15', 460000), sal('2026-12-15', 450000)], [], new Set())
    expect(s[0]?.amountCents).toBe(460000)
    expect(s[0]?.varies).toBe(true)
  })
  it('parou: sem ocorrência há mais de 2 meses não sugere', () => {
    const rows = [sal('2026-04-13', 400000), sal('2026-05-13', 400000)]
    expect(suggestIncomePlans(rows, [], new Set(), { today: '2027-01-02' })).toEqual([])
    expect(suggestIncomePlans([sal('2026-11-13', 400000), sal('2026-12-13', 400000)], [], new Set(), { today: '2027-01-02' })).toHaveLength(1)
  })
  it('fica de fora: a revisar, categoria de gasto, resgate/investimento/rendimento e Pix do próprio nome ou de pessoas', () => {
    const two = (description: string, extra: object = {}) => [
      { ...inc('2026-11-10', 300000, description), ...extra }, { ...inc('2026-12-10', 300000, description), ...extra }]
    const opts = { today: '2027-01-02', excludeNames: ['Fulano', 'Beltrana Silva'] }
    expect(suggestIncomePlans(two('FREELA EXEMPLO', { needsReview: true }), [], new Set(), opts)).toEqual([])
    expect(suggestIncomePlans(two('PIX TRANSF EXEMPLO', { categoryKind: 'expense' }), [], new Set(), opts)).toEqual([])
    expect(suggestIncomePlans(two('CDB EXEMPLO', { categoryName: 'Resgate de investimento' }), [], new Set(), opts)).toEqual([])
    expect(suggestIncomePlans(two('RESGATE CDB EXEMPLO'), [], new Set(), opts)).toEqual([])
    expect(suggestIncomePlans(two('PIX TRANSF FULANO 10/12'), [], new Set(), opts)).toEqual([])
    expect(suggestIncomePlans(two('PIX TRANSF BELTRANA'), [], new Set(), opts)).toEqual([])
    expect(suggestIncomePlans(two('PIX TRANSF FULANINHA'), [], new Set(), opts)).toHaveLength(1)
  })
  it('dia 30 e dia 1º contam como perto (virada do mês)', () => {
    const s = suggestIncomePlans([sal('2026-10-30', 500000), sal('2026-12-01', 500000)], [], new Set())
    expect(s).toHaveLength(1)
  })
})

describe('entrada cadastrada que parou', () => {
  it('criada antes, sem receber nos 2 meses anteriores nem no atual: parou', () => {
    const p = plan({ id: 'a', day: 15, description: 'REMUNERACAO/SALARIO' })
    const created = new Map([['a', '2026-06-01']])
    expect(stoppedPlans([p], [inc('2026-10-15', 500000)], '2027-01-02', created)).toEqual(['a'])
    expect(stoppedPlans([p], [inc('2026-11-15', 500000)], '2027-01-02', created)).toEqual([])
    // Nova (criada há pouco) ainda não tem como ter parado
    expect(stoppedPlans([p], [], '2027-01-02', new Map([['a', '2026-12-01']]))).toEqual([])
    expect(stoppedPlans([{ ...p, archived: true }], [], '2027-01-02', created)).toEqual([])
  })
})

describe('entradas que se repetem viram previstas quando nada foi cadastrado', () => {
  it('cada sugestão vira uma entrada prevista', () => {
    const s = suggestIncomePlans([inc('2026-11-15', 400000), inc('2026-12-15', 400000)], [], new Set())
    expect(plansFromSuggestions(s)).toEqual([{ id: 'sug:income:remuneracao salario|15', description: 'REMUNERACAO/SALARIO', amountCents: 400000, varies: false, day: 15, archived: false }])
  })
})
