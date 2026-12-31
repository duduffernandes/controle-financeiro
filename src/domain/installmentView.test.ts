import { describe, expect, it } from 'vitest'
import { monthOf } from '../lib/months'
import { installmentInfos, installmentSummary, installmentEndingsIn } from './installmentView'
import type { Tx } from './types'

const tx = (id: string, date: string, cents: number, n: number | null, total: number | null, description = 'LOJA EXEMPLO'): Tx => ({
  id, ownerId: 'u', kind: 'expense', scope: 'personal', date, amountCents: cents, accountId: null, cardId: 'c1',
  transferAccountId: null, direction: null, categoryId: null, description, installmentNumber: n, installmentTotal: total, outsideAverage: false,
})
const byDate = (t: Tx) => monthOf(t.date)

describe('installmentInfos', () => {
  it('parcela 2 de 4: faltam 2, termina 2 meses depois, total e o que falta', () => {
    const infos = installmentInfos([tx('a', '2026-12-10', 17850, 2, 4)], byDate)
    expect(infos.get('a')).toMatchObject({ number: 2, total: 4, left: 2, lastMonth: '2027-02', totalCents: 71400, remainingCents: 35700, isLast: false })
  })
  it('a 1ª parcela com centavos a mais entra no total', () => {
    const infos = installmentInfos([tx('a', '2026-11-10', 10001, 1, 3), tx('b', '2026-12-10', 10000, 2, 3)], byDate)
    expect(infos.get('b')).toMatchObject({ totalCents: 30001, remainingCents: 10000, left: 1 })
    expect(infos.get('a')?.parcels.map((p) => [p.number, p.month, p.cents, p.known])).toEqual([
      [1, '2026-11', 10001, true], [2, '2026-12', 10000, true], [3, '2027-01', 10000, false]])
  })
  it('última parcela', () => {
    expect(installmentInfos([tx('a', '2026-12-10', 5000, 2, 2)], byDate).get('a')).toMatchObject({ isLast: true, left: 0, remainingCents: 0 })
  })
  it('lançamento sem parcela não aparece', () => {
    expect(installmentInfos([tx('a', '2026-12-10', 5000, null, null)], byDate).size).toBe(0)
  })
})

describe('installmentSummary', () => {
  it('soma o que falta, o valor do mês e quantas terminam', () => {
    const infos = installmentInfos([tx('a', '2026-12-10', 17850, 2, 4), tx('b', '2026-12-11', 166900, 2, 2, 'FARMACIA EXEMPLO')], byDate)
    expect(installmentSummary([...infos.values()])).toEqual({ count: 2, remainingCents: 35700, perMonthCents: 184750, endingCount: 1, endingCents: 166900 })
  })
})

describe('installmentEndingsIn', () => {
  it('compras que terminam no mês e quanto passa a sobrar', () => {
    const txs = [tx('a', '2026-12-10', 17850, 2, 4), tx('b', '2026-12-11', 166900, 2, 2, 'FARMACIA EXEMPLO'), tx('c', '2026-11-11', 3000, 1, 2, 'OUTRA LOJA')]
    expect(installmentEndingsIn(txs, byDate, '2026-12')).toEqual({ count: 2, freedCents: 169900 })
  })
})
