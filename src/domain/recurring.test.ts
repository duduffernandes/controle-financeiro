import { describe, expect, it } from 'vitest'
import { cancelKey, detectRecurring, notRecurringKey, recurringTotals } from './recurring'
import type { Tx } from './types'

const tx = (date: string, amountCents: number, description: string, p: Partial<Tx> = {}): Tx => ({
  id: `${date}${description}${amountCents}`, ownerId: 'u', kind: 'expense', scope: 'personal', date, amountCents, accountId: null, cardId: 'azul',
  transferAccountId: null, direction: null, categoryId: 'cat', description, installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
})
const today = '2026-12-29'
/** A mesma cobrança nos meses dados (aaaa-mm), no dia indicado */
const monthly = (months: string[], day: number, cents: number | number[], description: string, p: Partial<Tx> = {}) =>
  months.map((m, i) => tx(`${m}-${String(day).padStart(2, '0')}`, Array.isArray(cents) ? (cents[i] ?? 0) : cents, description, p))
const run = (txs: Tx[], o: Partial<Parameters<typeof detectRecurring>[0]> = {}) =>
  detectRecurring({ txs, bills: [], dismissed: new Set(), today, ...o })

describe('compras que se repetem (Recorrentes)', () => {
  it('3 meses seguidos com valor igual → recorrente, com próxima data e os últimos valores', () => {
    const [r] = run(monthly(['2026-10', '2026-11', '2026-12'], 20, 3990, 'STREAMING EXEMPLO'))
    expect(r).toMatchObject({
      key: 'streaming exemplo', description: 'STREAMING EXEMPLO', day: 20, latest: 3990, last: [3990, 3990, 3990],
      next: '2027-01-20', group: 'servicos', badges: [], cardId: 'azul', billId: null,
    })
  })
  it('só 2 meses, meses com buraco ou duas cobranças no mesmo mês não contam', () => {
    expect(run(monthly(['2026-11', '2026-12'], 5, 1000, 'LOJA X'))).toEqual([])
    expect(run(monthly(['2026-08', '2026-10', '2026-12'], 5, 1000, 'LOJA X'))).toEqual([])
    expect(run([...monthly(['2026-10', '2026-11', '2026-12'], 5, 1000, 'LOJA X'), tx('2026-12-20', 1000, 'LOJA X')])).toEqual([])
  })
  it('valor muito diferente, parcela, receita e categorias puladas ficam de fora', () => {
    expect(run(monthly(['2026-10', '2026-11', '2026-12'], 5, [1000, 1000, 3000], 'LOJA X'))).toEqual([])
    expect(run(monthly(['2026-10', '2026-11', '2026-12'], 5, 1000, 'LOJA X', { installmentNumber: 1, installmentTotal: 3 }))).toEqual([])
    expect(run(monthly(['2026-10', '2026-11', '2026-12'], 5, 1000, 'LOJA X', { kind: 'income' }))).toEqual([])
    expect(run(monthly(['2026-10', '2026-11', '2026-12'], 5, 1000, 'APLIC EXEMPLO', { categoryId: 'inv' }), { skipCategories: new Set(['inv']) })).toEqual([])
  })
  it('conta fixa: já existe uma conta a pagar com o mesmo nome', () => {
    const [r] = run(monthly(['2026-10', '2026-11', '2026-12'], 2, 9900, 'ACADEMIA EXEMPLO'),
      { bills: [{ id: 'b1', description: 'Academia exemplo', archived: false }, { id: 'b2', description: 'Outra', archived: false }] })
    expect(r?.badges).toEqual(['fixa'])
    expect(r?.billId).toBe('b1')
    // Conta arquivada não conta
    expect(run(monthly(['2026-10', '2026-11', '2026-12'], 2, 9900, 'ACADEMIA EXEMPLO'), { bills: [{ id: 'b1', description: 'Academia exemplo', archived: true }] })[0]?.badges).toEqual([])
  })
  it('aumentou: valores iguais e o último mais caro (diferença e %)', () => {
    const [r] = run(monthly(['2026-10', '2026-11', '2026-12'], 10, [2190, 2190, 2490], 'MUSICA EXEMPLO'))
    expect(r?.badges).toEqual(['aumentou'])
    expect(r).toMatchObject({ increaseCents: 300, increasePct: 14 })
  })
  it('valor varia: luz e água mudam todo mês (não é "aumentou")', () => {
    const [r] = run(monthly(['2026-10', '2026-11', '2026-12'], 8, [16500, 17200, 18000], 'LUZ EXEMPLO', { scope: 'household', cardId: null, accountId: 'cc' }))
    expect(r?.badges).toEqual(['varia'])
    expect(r?.group).toBe('casa')
    expect(r?.accountId).toBe('cc')
  })
  it('contas da casa: marcada como Casa, conta de consumo ou categoria Moradia', () => {
    expect(run(monthly(['2026-10', '2026-11', '2026-12'], 8, 12000, 'INTERNET FIBRA EXEMPLO'))[0]?.group).toBe('casa')
    expect(run(monthly(['2026-10', '2026-11', '2026-12'], 5, 150000, 'ALUGUEL EXEMPLO', { categoryId: 'mor' }), { categoryLabel: (id) => (id === 'mor' ? 'Moradia › Aluguel' : '') })[0]?.group).toBe('casa')
  })
  it('parou: passou mais de 10 dias da data esperada sem cobrança', () => {
    const [r] = run(monthly(['2026-08', '2026-09', '2026-10'], 20, 1090, 'CLUBE EXEMPLO'))
    expect(r?.badges).toEqual(['parou'])
    expect(r?.next).toBeNull()
    // Ainda dentro do prazo: não parou
    expect(run(monthly(['2026-09', '2026-10', '2026-11'], 25, 1090, 'CLUBE EXEMPLO'))[0]?.badges).toEqual([])
    expect(run(monthly(['2026-09', '2026-10', '2026-11'], 25, 1090, 'CLUBE EXEMPLO'))[0]?.next).toBe('2026-12-25')
  })
  it('parecido com outro: dois serviços de vídeo ativos', () => {
    const r = run([
      ...monthly(['2026-10', '2026-11', '2026-12'], 15, 3990, 'NETFLIX COM'),
      ...monthly(['2026-10', '2026-11', '2026-12'], 18, 3390, 'DISNEY PLUS'),
      ...monthly(['2026-10', '2026-11', '2026-12'], 10, 2190, 'SPOTIFY'),
    ])
    expect(r.find((x) => x.key === 'netflix com')?.badges).toEqual(['parecido'])
    expect(r.find((x) => x.key === 'netflix com')?.similar).toEqual(['disney plus'])
    expect(r.find((x) => x.key === 'spotify')?.badges).toEqual([])
  })
  it('"Não é recorrente" some de vez; "cancelada" some até aparecer cobrança de novo depois', () => {
    const txs = monthly(['2026-09', '2026-10', '2026-11'], 20, 1090, 'CLUBE EXEMPLO')
    expect(run(txs, { dismissed: new Set([notRecurringKey('clube exemplo')]) })).toEqual([])
    expect(run(txs, { dismissed: new Set([cancelKey('clube exemplo', '2026-11')]) })).toEqual([])
    expect(run([...txs, tx('2026-12-20', 1090, 'CLUBE EXEMPLO')], { dismissed: new Set([cancelKey('clube exemplo', '2026-11')]) })).toHaveLength(1)
    expect(notRecurringKey('clube exemplo').length).toBeLessThanOrEqual(80)
  })
  it('totais: por mês soma só as ativas; por ano × 12; quantas já são contas fixas', () => {
    const items = run([
      ...monthly(['2026-10', '2026-11', '2026-12'], 20, 3990, 'STREAMING EXEMPLO'),
      ...monthly(['2026-10', '2026-11', '2026-12'], 2, 9900, 'ACADEMIA EXEMPLO'),
      ...monthly(['2026-08', '2026-09', '2026-10'], 20, 1090, 'CLUBE EXEMPLO'),
    ], { bills: [{ id: 'b1', description: 'Academia exemplo', archived: false }] })
    expect(recurringTotals(items)).toEqual({ monthly: 13890, yearly: 166680, found: 3, fixed: 1 })
  })
  it('só olha os últimos 6 meses', () => {
    expect(run(monthly(['2026-03', '2026-04', '2026-05'], 5, 1000, 'LOJA X'))).toEqual([])
  })
})

describe('A receber nos recorrentes', () => {
  it('cobrança toda da outra pessoa não é recorrente minha; parte usa só o meu valor', () => {
    expect(run(monthly(['2026-10', '2026-11', '2026-12'], 8, 4990, 'PLANO CELULAR EXEMPLO', { personId: 'mae' }))).toEqual([])
    const [r] = run(monthly(['2026-10', '2026-11', '2026-12'], 8, 10000, 'INTERNET EXEMPLO', { personId: 'mae', personCents: 4000 }))
    expect(r).toMatchObject({ latest: 6000, last: [6000, 6000, 6000] })
  })
})
