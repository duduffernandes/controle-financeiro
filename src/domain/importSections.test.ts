import { describe, expect, it } from 'vitest'
import { missingFromFile, periodGap, refundCandidates, sameInFile, sectionOf } from './importSections'
import type { ExistingTx } from '../import/dedupe'
import type { ParsedRow } from '../import/types'

const row = (description: string, signedCents: number, date: string): ParsedRow => ({ line: 1, original: description, date, signedCents, description, externalId: null })
const ex = (v: Partial<ExistingTx> & { id: string; signedCents: number; date: string; description: string }): ExistingTx => ({
  amountCents: Math.abs(v.signedCents), fingerprint: 'f', externalId: null, importBatchId: 'b1', ...v,
})

describe('estorno', () => {
  const compra = ex({ id: 'c1', signedCents: -12990, date: '2026-12-02', description: 'LOJA DE ROUPAS EXEMPLO' })
  it('crédito com o valor de uma compra do mesmo lugar há 16 dias', () => {
    expect(refundCandidates([row('LOJA DE ROUPAS EX ESTORNO', 12990, '2026-12-18')], [compra], 90)).toEqual([compra])
  })
  it('compra de 100 dias atrás não conta com limite de 90', () => {
    expect(refundCandidates([row('LOJA DE ROUPAS EX', 12990, '2027-03-12')], [compra], 90)).toEqual([null])
  })
  it('outro lugar ou outro valor não conta; débito não conta', () => {
    expect(refundCandidates([row('MERCADO', 12990, '2026-12-18'), row('LOJA DE ROUPAS', 12000, '2026-12-18'), row('LOJA DE ROUPAS', -12990, '2026-12-18')], [compra], 90))
      .toEqual([null, null, null])
  })
  it('cada compra é usada uma vez', () => {
    expect(refundCandidates([row('LOJA DE ROUPAS', 12990, '2026-12-18'), row('LOJA DE ROUPAS', 12990, '2026-12-19')], [compra], 90)).toEqual([compra, null])
  })
})

describe('sumiu do arquivo', () => {
  const period = { start: '2026-11-28', end: '2026-12-27' }
  const a = ex({ id: 'a', signedCents: -8430, date: '2026-12-20', description: 'MERCADO BOM PRECO', importBatchId: 'old' })
  const b = ex({ id: 'b', signedCents: -1000, date: '2026-12-21', description: 'PADARIA', importBatchId: 'old' })
  const fora = ex({ id: 'c', signedCents: -1000, date: '2026-11-10', description: 'PADARIA', importBatchId: 'old' })
  const manual = ex({ id: 'd', signedCents: -1000, date: '2026-12-10', description: 'Padaria', importBatchId: null, fingerprint: null })
  const outraOrigem = ex({ id: 'e', signedCents: -1000, date: '2026-12-10', description: 'X', importBatchId: 'outro' })
  const parcela = ex({ id: 'p', signedCents: -1000, date: '2026-12-10', description: 'LOJA', importBatchId: 'old', installmentNumber: 3, installmentTotal: 10 })
  it('só compras de lotes da mesma origem, dentro do período, que não vieram agora', () => {
    expect(missingFromFile([a, b, fora, manual, outraOrigem, parcela], period, new Set(['old']), new Set(['b'])).map((t) => t.id)).toEqual(['a'])
  })
})

describe('compras iguais no arquivo', () => {
  it('agrupa mesmo dia, valor e lugar', () => {
    expect(sameInFile([row('DELIVERY EXEMPLO', -495, '2026-12-06'), row('OUTRA', -495, '2026-12-06'), row('DELIVERY EXEMPLO SP', -495, '2026-12-06')])).toEqual([[0, 2]])
  })
})

describe('buraco entre importações', () => {
  it('faltam 26 e 27/11', () => expect(periodGap('2026-11-25', '2026-11-28')).toEqual({ from: '2026-11-26', to: '2026-11-27' }))
  it('dia seguinte não é buraco', () => expect(periodGap('2026-11-25', '2026-11-26')).toBeNull())
  it('sem importação anterior ou arquivo que sobrepõe', () => {
    expect(periodGap(null, '2026-11-26')).toBeNull()
    expect(periodGap('2026-11-25', '2026-11-20')).toBeNull()
  })
})

describe('seção de cada linha', () => {
  it.each([
    [{ kind: 'new' }, null, false, { section: 'new', doubt: null }],
    [{ kind: 'new' }, 'c1', false, { section: 'doubt', doubt: 'refund' }],
    [{ kind: 'new' }, null, true, { section: 'doubt', doubt: 'person' }],
    [{ kind: 'duplicate', reason: 'fitid', txId: 'x', since: null }, null, false, { section: 'existing', doubt: null }],
    [{ kind: 'changed', txId: 'x', oldCents: -1, oldDate: '2026-12-01' }, null, false, { section: 'doubt', doubt: 'value' }],
    [{ kind: 'match', txId: 'x', description: '', date: '', mode: 'same', oldCents: -1 }, null, false, { section: 'doubt', doubt: 'manual' }],
    [{ kind: 'match', txId: 'x', description: '', date: '', mode: 'total', oldCents: -1 }, null, false, { section: 'doubt', doubt: 'total' }],
    [{ kind: 'match', txId: 'x', description: '', date: '', mode: 'installment', oldCents: -1 }, null, false, { section: 'existing', doubt: null }],
  ] as const)('%o', (status, refund, person, out) => expect(sectionOf(status, refund, person)).toEqual(out))
})
