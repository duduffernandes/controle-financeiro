/** Histórico de toda importação: contagens, mudanças (desfazer) e preferências da importação (dados fictícios). */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetFixtures, signIn } from './helpers'
import { applyFixes, revertChanges, runImport, undoImport } from '../../src/data/importWrite'

let eduardo: SupabaseClient
let camila: SupabaseClient
let card: string

beforeAll(async () => {
  await resetFixtures()
  ;[eduardo, camila] = await Promise.all([signIn('eduardo'), signIn('camila')])
  const c = await eduardo.from('cards').insert({ institution: 'Banco', nickname: 'Cartão Exemplo', last4: '4321', closing_day: 3, due_day: 10 }).select('id').single<{ id: string }>()
  card = c.data?.id ?? ''
})

const batch = (v: object = {}) => eduardo.from('import_batches').insert({ card_id: card, format: 'pdf', ...v })
  .select('id, file_name, new_count, existing_count, changed_count, doubt_count, pending_count, changes').single<Record<string, unknown>>()

describe('lote com contagens', () => {
  it('lote com 0 novos fica registrado com o resumo', async () => {
    const r = await batch({ file_name: 'fatura-exemplo.pdf', new_count: 0, existing_count: 33, changed_count: 2, doubt_count: 3, pending_count: 1 })
    expect(r.error).toBeNull()
    expect(r.data).toMatchObject({ file_name: 'fatura-exemplo.pdf', new_count: 0, existing_count: 33, changed_count: 2, doubt_count: 3, pending_count: 1, changes: [] })
  })
  it('a Camila não lê os lotes do Eduardo', async () => {
    const r = await batch()
    expect((await camila.from('import_batches').select('id').eq('id', String(r.data?.id))).data).toEqual([])
  })
  it('recusa contagem negativa, nome longo e mudanças demais', async () => {
    expect((await batch({ new_count: -1 })).error).not.toBeNull()
    expect((await batch({ file_name: 'x'.repeat(121) })).error).not.toBeNull()
    expect((await batch({ changes: Array.from({ length: 2001 }, () => ({ op: 'update' })) })).error).not.toBeNull()
    expect((await batch({ changes: { op: 'update' } })).error).not.toBeNull()
  })
  it('lançamento da Casa com valor atualizado muda também em household_expenses', async () => {
    const t = await eduardo.from('transactions').insert({ kind: 'expense', scope: 'household', date: '2026-12-04', amount_cents: 3990, card_id: card, description: 'Streaming exemplo' })
      .select('id').single<{ id: string }>()
    const id = t.data?.id ?? ''
    expect((await eduardo.from('transactions').update({ amount_cents: 3950 }).eq('id', id)).error).toBeNull()
    const h = await camila.from('household_expenses').select('amount_cents').eq('transaction_id', id).single<{ amount_cents: number }>()
    expect(h.data?.amount_cents).toBe(3950)
  })
})

describe('preferências da importação', () => {
  it('guarda e lê import_settings da própria pessoa', async () => {
    const s = { valuePct: 5, valueCents: 200, refundDays: 90, manualMonths: 3 }
    const u = await eduardo.from('user_preferences').upsert({ import_settings: s }, { onConflict: 'owner_id' }).select('import_settings').single<{ import_settings: unknown }>()
    expect(u.error).toBeNull()
    expect(u.data?.import_settings).toEqual(s)
    expect((await eduardo.from('user_preferences').upsert({ import_settings: [1] }, { onConflict: 'owner_id' })).error).not.toBeNull()
  })
})

describe('gravar e desfazer a importação', () => {
  it('desfazer volta o manual ligado, o valor atualizado e o apagado; o lote some', async () => {
    const ins = async (v: object) => (await eduardo.from('transactions').insert({ kind: 'expense', scope: 'personal', card_id: card, ...v }).select('id').single<{ id: string }>()).data?.id ?? ''
    const manual = await ins({ date: '2026-11-20', amount_cents: 60000, description: 'Academia', notes: 'plano anual' })
    const ajustado = await ins({ date: '2026-12-04', amount_cents: 3990, description: 'STREAMING EXEMPLO', fingerprint: 'a'.repeat(64) })
    const sumiu = await ins({ date: '2026-12-20', amount_cents: 8430, description: 'MERCADO BOM PRECO', fingerprint: 'b'.repeat(64), original_description: 'MERCADO BOM PRECO SP' })
    const r = await runImport(eduardo, {
      batch: { account_id: null, card_id: card, format: 'pdf', bank: null, period_start: '2026-11-28', period_end: '2026-12-27', file_name: 'fatura-exemplo.pdf' },
      inserts: [{ kind: 'expense', scope: 'personal', date: '2026-12-22', amount_cents: 21000, account_id: null, card_id: card, transfer_account_id: null, direction: null,
        category_id: null, description: 'POSTO AVENIDA', original_description: 'POSTO AVENIDA', notes: null, installment_number: null, installment_total: null,
        outside_average: false, fingerprint: 'c'.repeat(64), external_id: null, needs_review: true, invoice_due: null, person_id: null, person_cents: null }],
      updates: [
        { id: manual, set: { date: '2026-12-04', amount_cents: 20000, installment_number: 1, installment_total: 3, fingerprint: 'd'.repeat(64), original_description: 'ACADEMIA EX 01/03', invoice_due: '2027-01-10' } },
        { id: ajustado, set: { amount_cents: 3950 } },
      ],
      deletes: [sumiu],
      counts: { new: 1, existing: 25, changed: 3, doubts: 4, pending: 1 },
    })
    expect(r).toMatchObject({ inserted: 1, updated: 2, deleted: 1 })
    const lote = await eduardo.from('import_batches').select('new_count, existing_count, changed_count, doubt_count, pending_count, row_count, file_name').eq('id', r.batchId).single()
    expect(lote.data).toEqual({ new_count: 1, existing_count: 25, changed_count: 3, doubt_count: 4, pending_count: 1, row_count: 1, file_name: 'fatura-exemplo.pdf' })
    const m = await eduardo.from('transactions').select('description, amount_cents, import_batch_id, notes, installment_number').eq('id', manual).single()
    expect(m.data).toEqual({ description: 'Academia', amount_cents: 20000, import_batch_id: null, notes: 'plano anual', installment_number: 1 })

    await undoImport(eduardo, r.batchId)
    const volta = await eduardo.from('transactions').select('id, date, amount_cents, fingerprint, installment_number, invoice_due, original_description').in('id', [manual, ajustado, sumiu]).order('date')
    expect(volta.data).toEqual([
      { id: manual, date: '2026-11-20', amount_cents: 60000, fingerprint: null, installment_number: null, invoice_due: null, original_description: null },
      { id: ajustado, date: '2026-12-04', amount_cents: 3990, fingerprint: 'a'.repeat(64), installment_number: null, invoice_due: null, original_description: null },
      { id: sumiu, date: '2026-12-20', amount_cents: 8430, fingerprint: 'b'.repeat(64), installment_number: null, invoice_due: null, original_description: 'MERCADO BOM PRECO SP' },
    ])
    expect((await eduardo.from('import_batches').select('id').eq('id', r.batchId)).data).toEqual([])
    expect((await eduardo.from('transactions').select('id').eq('fingerprint', 'c'.repeat(64))).data).toEqual([])
  })

  it('arquivo sem nada novo fica registrado com 0', async () => {
    const r = await runImport(eduardo, {
      batch: { account_id: null, card_id: card, format: 'pdf', bank: null, period_start: null, period_end: null, file_name: null },
      inserts: [], updates: [], deletes: [], counts: { new: 0, existing: 33, changed: 0, doubts: 0, pending: 0 },
    })
    const lote = await eduardo.from('import_batches').select('new_count, existing_count').eq('id', r.batchId).single()
    expect(lote.data).toEqual({ new_count: 0, existing_count: 33 })
  })
})

const FP = 'f'.repeat(64)
describe('corrigir pelas revisões de Ajustes → Importação', () => {
  it('lançado à mão repetido: apaga o importado, liga o manual e o Desfazer volta os dois', async () => {
    const b = await batch()
    const mao = await eduardo.from('transactions').insert({ kind: 'expense', scope: 'personal', date: '2026-11-01', amount_cents: 4590, card_id: card, description: 'Academia à mão' }).select('id').single<{ id: string }>()
    const imp = await eduardo.from('transactions').insert({ kind: 'expense', scope: 'personal', date: '2026-11-03', amount_cents: 4590, card_id: card, description: 'ACADEMIA EXEMPLO', fingerprint: FP, import_batch_id: b.data?.id }).select('id').single<{ id: string }>()
    expect(mao.error).toBeNull()
    expect(imp.error).toBeNull()
    const maoId = mao.data?.id ?? ''
    const impId = imp.data?.id ?? ''
    const changes = await applyFixes(eduardo, { deletes: [impId], updates: [{ id: maoId, set: { date: '2026-11-03', fingerprint: FP, original_description: 'ACADEMIA EXEMPLO' } }] })
    expect(changes).toHaveLength(2)
    const now = await eduardo.from('transactions').select('id, description, fingerprint, date').in('id', [maoId, impId])
    expect(now.data).toEqual([{ id: maoId, description: 'Academia à mão', fingerprint: FP, date: '2026-11-03' }])
    await revertChanges(eduardo, changes)
    const back = await eduardo.from('transactions').select('id, fingerprint, date').in('id', [maoId, impId]).order('date')
    expect(back.data).toEqual([{ id: maoId, fingerprint: null, date: '2026-11-01' }, { id: impId, fingerprint: FP, date: '2026-11-03' }])
  })
})
