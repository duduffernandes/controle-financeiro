import { describe, expect, it } from 'vitest'
import { kindWithRule, suggestReceipt } from './classify'
import { buildPlan, buildReviewRows, type Source } from './plan'
import { classifyRows, type ExistingTx } from './dedupe'
import type { ParsedRow } from './types'

const A: Source = { type: 'account', id: 'acc-a' }
const C: Source = { type: 'card', id: 'card-c' }
let n = 0
const row = (description: string, signedCents: number, date = '2026-12-10'): ParsedRow =>
  ({ line: ++n, date, description, original: description, signedCents, externalId: null } as ParsedRow)
const review = (rows: ParsedRow[], source: Source, rules: Parameters<typeof buildReviewRows>[0]['rules']) =>
  buildReviewRows({ rows, fingerprints: rows.map((_, i) => `fp${i}`), statuses: rows.map(() => ({ kind: 'new' as const })), source, rules, history: [], cardsPaidFromSource: [] })

describe('regra de pessoa na importação', () => {
  it('"sempre da Mãe": o gasto ganha a pessoa (conta e cartão)', () => {
    const rules = [{ pattern: 'plano celular exemplo', categoryId: null, scope: null, kind: null, personId: 'mae' }]
    const [r] = review([row('PLANO CELULAR EXEMPLO', -4990)], C, rules)
    expect(r).toMatchObject({ kind: 'expense', personId: 'mae' })
    expect(buildPlan(review([row('PLANO CELULAR EXEMPLO', -4990)], A, rules), A).inserts[0]).toMatchObject({ kind: 'expense', person_id: 'mae', person_cents: null })
  })
  it('regra de recebimento: Pix recebido vira settlement de entrada com a pessoa', () => {
    const rules = [{ pattern: 'pix recebido mae', categoryId: null, scope: null, kind: 'settlement' as const, personId: 'mae' }]
    const rv = review([row('PIX RECEBIDO MAE EXEMPLO', 45280)], A, rules)
    expect(rv[0]).toMatchObject({ kind: 'settlement', personId: 'mae' })
    expect(buildPlan(rv, A).inserts[0]).toMatchObject({ kind: 'settlement', direction: 'in', person_id: 'mae', category_id: null })
  })
  it('regra de recebimento numa saída ou no cartão não muda nada', () => {
    expect(kindWithRule('expense', { kind: 'settlement' }, { signedCents: -100 }, 'account')).toBe('expense')
    expect(kindWithRule('expense', { kind: 'settlement' }, { signedCents: 100 }, 'card')).toBe('expense')
    expect(kindWithRule('income', { kind: 'settlement' }, { signedCents: 100 }, 'account')).toBe('settlement')
    const rules = [{ pattern: 'pix recebido mae', categoryId: null, scope: null, kind: 'settlement' as const, personId: 'mae' }]
    expect(review([row('PIX RECEBIDO MAE EXEMPLO', -100)], A, rules)[0]).toMatchObject({ kind: 'expense', personId: null })
  })
  it('gasto da Casa não leva a pessoa', () => {
    const rules = [{ pattern: 'mercado exemplo', categoryId: null, scope: 'household' as const, kind: null, personId: 'mae' }]
    expect(review([row('MERCADO EXEMPLO', -1000)], A, rules)[0]).toMatchObject({ scope: 'household', personId: null })
  })
})

describe('suggestReceipt', () => {
  it('valor exato de uma pessoa só', () => {
    expect(suggestReceipt({ signedCents: 45280 }, [{ personId: 'mae', due: 45280 }, { personId: 'irma', due: 11980 }])).toBe('mae')
  })
  it('duas pessoas com o mesmo valor, valor diferente ou saída: nada', () => {
    expect(suggestReceipt({ signedCents: 1000 }, [{ personId: 'mae', due: 1000 }, { personId: 'irma', due: 1000 }])).toBeNull()
    expect(suggestReceipt({ signedCents: 1001 }, [{ personId: 'mae', due: 1000 }])).toBeNull()
    expect(suggestReceipt({ signedCents: -1000 }, [{ personId: 'mae', due: 1000 }])).toBeNull()
  })
})

describe('recebimento à mão e Pix importado depois', () => {
  it('é o mesmo: "Só conferir", sem contar em dobro', () => {
    const existing: ExistingTx[] = [{ id: 'rec1', date: '2026-12-20', amountCents: 45280, signedCents: 45280, description: 'Recebimento · Mãe Exemplo', fingerprint: null, externalId: null, importBatchId: null }]
    const st = classifyRows([row('PIX RECEBIDO FULANA', 45280, '2026-12-22')], ['fp'], existing)
    expect(st[0]).toMatchObject({ kind: 'match', txId: 'rec1' })
  })
})

describe('regra com nome escolhido', () => {
  it('a descrição vira o nome da regra; a linha original do arquivo fica guardada', () => {
    const rules = [{ pattern: 'rend pago aplic', categoryId: null, scope: null, kind: null, renameTo: 'Banco Rendimentos' }]
    const rv = review([row('REND PAGO APLIC AUT EXEMPLO', 3)], A, rules)
    const [ins] = buildPlan(rv, A).inserts
    expect(ins).toMatchObject({ description: 'Banco Rendimentos', original_description: 'REND PAGO APLIC AUT EXEMPLO' })
  })
  it('sem nome na regra, fica a descrição do arquivo', () => {
    const rules = [{ pattern: 'rend pago aplic', categoryId: null, scope: null, kind: 'income' as const }]
    expect(buildPlan(review([row('REND PAGO APLIC AUT EXEMPLO', 3)], A, rules), A).inserts[0]).toMatchObject({ description: 'REND PAGO APLIC AUT EXEMPLO' })
  })
})
