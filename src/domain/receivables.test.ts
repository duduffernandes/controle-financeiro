import { describe, expect, it } from 'vitest'
import { personHistory, personShare, receivableByPerson, receivableItems, shareText, suggestPersonRules, type ReceivableTx } from './receivables'
import type { YearMonth } from '../lib/months'
import { spendingEffect } from './rules'

let n = 0
const t = (p: Partial<ReceivableTx>): ReceivableTx => ({
  id: `t${++n}`, kind: 'expense', direction: null, amountCents: 1000, personId: 'mae', personCents: null,
  date: '2026-12-05', cardId: null, invoiceDue: null, ...p,
})
const byDate = (x: ReceivableTx) => x.date.slice(0, 7)

describe('personShare', () => {
  it('inteiro, parte, sem pessoa e recebimento', () => {
    expect(personShare(t({ amountCents: 18640 }))).toBe(18640)
    expect(personShare(t({ amountCents: 23000, personCents: 8000 }))).toBe(8000)
    expect(personShare(t({ personId: null }))).toBe(0)
    expect(personShare(t({ kind: 'settlement', direction: 'in' }))).toBe(0)
  })
})

describe('spendingEffect desconta a parte da pessoa', () => {
  it('parte, inteiro e estorno', () => {
    expect(spendingEffect({ kind: 'expense', amountCents: 23000, personId: 'mae', personCents: 8000 })).toBe(15000)
    expect(spendingEffect({ kind: 'expense', amountCents: 23000, personId: 'mae', personCents: null })).toBe(0)
    expect(spendingEffect({ kind: 'refund', amountCents: 5000, personId: 'mae', personCents: 2000 })).toBe(-3000)
    expect(spendingEffect({ kind: 'expense', amountCents: 23000 })).toBe(23000)
  })
})

describe('receivableByPerson', () => {
  const nov = [t({ date: '2026-11-20', amountCents: 4000 })]
  const dez = [t({ date: '2026-12-05', amountCents: 18640 }), t({ date: '2026-12-10', amountCents: 4990 }), t({ date: '2026-12-15', amountCents: 17650 })]
  it('dezembro com 3 gastos e R$ 40 que sobraram de novembro', () => {
    const m = receivableByPerson([...nov, ...dez], '2026-12', byDate).get('mae')
    expect(m).toEqual({ personId: 'mae', previous: 4000, month: 41280, received: 0, due: 45280, count: 3, status: 'open' })
  })
  it('recebimento do total em janeiro deixa janeiro acertado', () => {
    const pix = t({ kind: 'settlement', direction: 'in', amountCents: 45280, date: '2027-01-04' })
    const m = receivableByPerson([...nov, ...dez, pix], '2027-01', byDate).get('mae')
    expect(m).toMatchObject({ previous: 45280, month: 0, received: 45280, due: 0, status: 'settled' })
  })
  it('recebimento parcial = falta parte; a mais = crédito', () => {
    const parcial = t({ kind: 'settlement', direction: 'in', amountCents: 10000, date: '2026-12-20' })
    expect(receivableByPerson([...dez, parcial], '2026-12', byDate).get('mae')).toMatchObject({ due: 31280, status: 'partial' })
    const mais = t({ kind: 'settlement', direction: 'in', amountCents: 50000, date: '2026-12-20' })
    expect(receivableByPerson([...dez, mais], '2026-12', byDate).get('mae')).toMatchObject({ due: -8720, status: 'credit' })
  })
  it('estorno diminui o que a pessoa deve', () => {
    const est = t({ kind: 'refund', amountCents: 1000, date: '2026-12-18' })
    expect(receivableByPerson([...dez, est], '2026-12', byDate).get('mae')).toMatchObject({ month: 40280, count: 4 })
  })
  it('compra no cartão conta no mês da fatura', () => {
    const c = t({ date: '2026-11-28', cardId: 'cc', amountCents: 3000 })
    const monthOf = (x: ReceivableTx) => (x.cardId ? '2026-12' : x.date.slice(0, 7))
    expect(receivableByPerson([c], '2026-12', monthOf).get('mae')).toMatchObject({ previous: 0, month: 3000, due: 3000 })
  })
  it('pessoa sem nada no mês e sem saldo = empty; lançamento sem pessoa fica fora', () => {
    const pix = t({ kind: 'settlement', direction: 'in', amountCents: 4000, date: '2026-11-25' })
    expect(receivableByPerson([...nov, pix, t({ personId: null })], '2026-12', byDate).get('mae')).toMatchObject({ due: 0, status: 'empty' })
    expect([...receivableByPerson([t({ personId: null })], '2026-12', byDate).keys()]).toEqual([])
  })
})

describe('receivableItems e shareText', () => {
  it('itens do mês da pessoa, por data', () => {
    const a = t({ date: '2026-12-10' }); const b = t({ date: '2026-12-02' }); const c = t({ date: '2026-12-03', personId: 'irma' })
    expect(receivableItems([a, b, c, t({ date: '2026-11-30' })], 'mae', '2026-12', byDate).map((x) => x.id)).toEqual([b.id, a.id])
  })
  it('texto para copiar', () => {
    const s = shareText('Mãe Exemplo', 'dezembro', [
      { date: '2026-12-05', label: 'Farmácia', cents: 18640 },
      { date: '2026-12-10', label: 'Plano de celular', cents: 4990 },
    ], 4000, 27630)
    expect(s).toBe('Despesas de dezembro · Mãe Exemplo\n05/12 Farmácia — R$ 186,40\n10/12 Plano de celular — R$ 49,90\nSobrou de antes — R$ 40,00\nTotal: R$ 276,30')
    expect(shareText('Mãe Exemplo', 'dezembro', [{ date: '2026-12-05', label: 'Farmácia', cents: 1000 }], 0, 1000))
      .toBe('Despesas de dezembro · Mãe Exemplo\n05/12 Farmácia — R$ 10,00\nTotal: R$ 10,00')
  })
})

describe('sugestão "Sempre da pessoa nesta loja"', () => {
  const t = (id: string, desc: string, p: { personId?: string | null; personCents?: number | null; scope?: 'personal' | 'household' } = {}) =>
    ({ id, description: desc, kind: 'expense' as const, scope: 'personal' as const, personId: null, personCents: null, ...p })
  it('3 compras inteiras da mesma pessoa na mesma loja viram sugestão', () => {
    const txs = [t('1', 'FARMACIA EXEMPLO 01', { personId: 'mae' }), t('2', 'FARMACIA EXEMPLO 02', { personId: 'mae' }), t('3', 'FARMACIA EXEMPLO', { personId: 'mae' })]
    expect(suggestPersonRules(txs, [], new Set())).toEqual([{ pattern: 'farmacia exemplo', personId: 'mae', count: 3 }])
  })
  it('menos de 3, parte só, outra pessoa misturada, regra já existente ou dispensada: nada', () => {
    const two = [t('1', 'PADARIA EXEMPLO', { personId: 'mae' }), t('2', 'PADARIA EXEMPLO', { personId: 'mae' })]
    expect(suggestPersonRules(two, [], new Set())).toEqual([])
    const parts = [...two, t('3', 'PADARIA EXEMPLO', { personId: 'mae', personCents: 100 })]
    expect(suggestPersonRules(parts, [], new Set())).toEqual([])
    const mixed = [...two, t('3', 'PADARIA EXEMPLO', { personId: 'mae' }), t('4', 'PADARIA EXEMPLO'), t('5', 'PADARIA EXEMPLO')]
    expect(suggestPersonRules(mixed, [], new Set())).toEqual([])
    const three = [...two, t('3', 'PADARIA EXEMPLO', { personId: 'mae' })]
    expect(suggestPersonRules(three, [{ pattern: 'padaria exemplo', categoryId: null, scope: 'personal', personId: 'mae' }], new Set())).toEqual([])
    expect(suggestPersonRules(three, [], new Set(['padaria exemplo']))).toEqual([])
  })
})

describe('histórico por pessoa', () => {
  it('12 meses: gasto (parte) e recebido por mês, do mais antigo ao atual', () => {
    const txs: ReceivableTx[] = [
      { id: 'a', kind: 'expense', direction: null, amountCents: 10000, date: '2026-11-05', cardId: null, invoiceDue: null, personId: 'mae', personCents: null },
      { id: 'b', kind: 'expense', direction: null, amountCents: 9000, date: '2026-12-05', cardId: null, invoiceDue: null, personId: 'mae', personCents: 3000 },
      { id: 'c', kind: 'settlement', direction: 'in', amountCents: 10000, date: '2026-12-02', cardId: null, invoiceDue: null, personId: 'mae' },
      { id: 'd', kind: 'expense', direction: null, amountCents: 500, date: '2026-12-05', cardId: null, invoiceDue: null, personId: 'irma' },
    ]
    const h = personHistory(txs, 'mae', '2026-12', (x) => x.date.slice(0, 7) as YearMonth)
    expect(h).toHaveLength(12)
    expect(h[0]).toEqual({ month: '2026-01', spent: 0, received: 0 })
    expect(h.slice(-2)).toEqual([{ month: '2026-11', spent: 10000, received: 0 }, { month: '2026-12', spent: 3000, received: 10000 }])
  })
})
