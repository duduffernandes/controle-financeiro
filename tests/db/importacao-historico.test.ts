/** Histórico de toda importação: contagens, mudanças (desfazer) e preferências da importação (dados fictícios). */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetFixtures, signIn } from './helpers'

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
