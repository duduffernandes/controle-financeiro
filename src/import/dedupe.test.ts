/** Casos do Conferir em seções (dados fictícios). */
import { describe, expect, it } from 'vitest'
import { classifyRows, type ExistingTx } from './dedupe'
import type { ParsedRow } from './types'
import { DEFAULT_IMPORT_SETTINGS } from '../domain/importSettings'

const row = (description: string, signedCents: number, date: string): ParsedRow => ({ line: 1, original: description, date, signedCents, description, externalId: null })
const ex = (v: Partial<ExistingTx> & { id: string; signedCents: number; date: string; description: string }): ExistingTx => ({
  amountCents: Math.abs(v.signedCents), fingerprint: null, externalId: null, importBatchId: null, ...v,
})
const S = DEFAULT_IMPORT_SETTINGS

describe('já no app guarda qual lançamento é', () => {
  it('duplicado pela impressão digital aponta o lançamento e a data do lote', () => {
    const e = ex({ id: 'x1', signedCents: -3990, date: '2026-12-04', description: 'STREAMING EXEMPLO', fingerprint: 'fp1', importBatchId: 'b1', batchCreatedAt: '2026-12-28T10:00:00Z' })
    expect(classifyRows([row('STREAMING EXEMPLO', -3990, '2026-12-04')], ['fp1'], [e], [], S)[0])
      .toEqual({ kind: 'duplicate', reason: 'fingerprint', txId: 'x1', since: '2026-12-28T10:00:00Z' })
  })
})

describe('valor mudou', () => {
  const sib = ex({ id: 's1', signedCents: -3990, date: '2026-12-04', description: 'STREAMING EXEMPLO', fingerprint: 'fpOutro', importBatchId: 'b1' })
  it('outro arquivo, mesmo dia e nome, R$ 0,40 a menos → changed', () => {
    expect(classifyRows([row('STREAMING EXEMPLO SP', -3950, '2026-12-04')], ['fpNovo'], [sib], [], S)[0])
      .toEqual({ kind: 'changed', txId: 's1', oldCents: -3990, oldDate: '2026-12-04' })
  })
  it('diferença de R$ 5 num valor de R$ 39,90 é outra compra', () => {
    expect(classifyRows([row('STREAMING EXEMPLO', -3490, '2026-12-04')], ['fpNovo'], [sib], [], S)[0]).toEqual({ kind: 'new' })
  })
  it('valor igual continua "outro arquivo"', () => {
    expect(classifyRows([row('STREAMING EXEMPLO', -3990, '2026-12-04')], ['fpNovo'], [sib], [], S)[0]).toMatchObject({ kind: 'duplicate', reason: 'other_file', txId: 's1' })
  })
})

describe('lançado à mão', () => {
  it('mesmo valor em até 3 dias → dúvida "same"', () => {
    const m = ex({ id: 'm1', signedCents: -9990, date: '2026-11-30', description: 'Academia' })
    expect(classifyRows([row('ACADEMIA EXEMPLO', -9990, '2026-12-01')], ['f'], [m], [], S)[0]).toMatchObject({ kind: 'match', txId: 'm1', mode: 'same' })
  })
  it('mesma parcela a 30 dias → liga sozinho ("installment")', () => {
    const m = ex({ id: 'm2', signedCents: -20000, date: '2026-11-02', description: 'Loja exemplo', installmentNumber: 2, installmentTotal: 10 })
    expect(classifyRows([row('LOJA EXEMPLO 02/10', -20000, '2026-12-02')], ['f'], [m], [{ number: 2, total: 10 }], S)[0])
      .toMatchObject({ kind: 'match', txId: 'm2', mode: 'installment' })
  })
  it('lançado pelo TOTAL (R$ 600) e o arquivo traz 1/3 de R$ 200 a 50 dias → "total"', () => {
    const m = ex({ id: 'm3', signedCents: -60000, date: '2026-10-15', description: 'Farmácia central' })
    expect(classifyRows([row('FARMACIA CENTRAL 01/03', -20000, '2026-12-04')], ['f'], [m], [{ number: 1, total: 3 }], S)[0])
      .toEqual({ kind: 'match', txId: 'm3', description: 'Farmácia central', date: '2026-10-15', mode: 'total', oldCents: -60000 })
  })
  it('lançado pelo total há mais de 2 meses não é reconhecido', () => {
    const m = ex({ id: 'm4', signedCents: -60000, date: '2026-09-01', description: 'Farmácia central' })
    expect(classifyRows([row('FARMACIA CENTRAL 01/03', -20000, '2026-12-04')], ['f'], [m], [{ number: 1, total: 3 }], S)[0]).toEqual({ kind: 'new' })
  })
  it('limite de meses vem das preferências', () => {
    const m = ex({ id: 'm5', signedCents: -60000, date: '2026-09-01', description: 'Farmácia central' })
    expect(classifyRows([row('FARMACIA CENTRAL 01/03', -20000, '2026-12-04')], ['f'], [m], [{ number: 1, total: 3 }], { ...S, manualMonths: 4 })[0]).toMatchObject({ mode: 'total' })
  })
})

describe('compras iguais', () => {
  it('duas iguais no arquivo e uma no app: a 2ª continua nova', () => {
    const e = ex({ id: 'd1', signedCents: -495, date: '2026-12-06', description: 'DELIVERY EXEMPLO', fingerprint: 'fpA', importBatchId: 'b1' })
    const r = classifyRows([row('DELIVERY EXEMPLO', -495, '2026-12-06'), row('DELIVERY EXEMPLO', -495, '2026-12-06')], ['fpA', 'fpB'], [e], [], S)
    expect(r.map((s) => s.kind)).toEqual(['duplicate', 'new'])
  })
})
