/** Fase 9 — fatura pelo vencimento do banco; ordem do Início. */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetFixtures, signIn } from './helpers'

let eduardo: SupabaseClient
let accountId: string
let cardId: string

beforeAll(async () => {
  await resetFixtures()
  eduardo = await signIn('eduardo')
  const a = await eduardo.from('accounts').insert({ institution: 'Banco', nickname: 'Conta', type: 'checking', reference_balance_cents: 0, reference_date: '2026-12-01' }).select('id').single<{ id: string }>()
  const c = await eduardo.from('cards').insert({ institution: 'Banco', nickname: 'Cartão', closing_day: 31, due_day: 7 }).select('id').single<{ id: string }>()
  if (!a.data || !c.data) throw new Error('faltou conta ou cartão')
  accountId = a.data.id
  cardId = c.data.id
})

describe('vencimento da fatura no lançamento', () => {
  it('aceita invoice_due em lançamento de cartão', async () => {
    const r = await eduardo.from('transactions').insert({ kind: 'expense', scope: 'personal', date: '2026-11-08', amount_cents: 14321, card_id: cardId, description: 'Parcela', invoice_due: '2026-12-07' })
    expect(r.error).toBeNull()
  })
  it('recusa invoice_due sem cartão', async () => {
    const r = await eduardo.from('transactions').insert({ kind: 'expense', scope: 'personal', date: '2026-11-08', amount_cents: 100, account_id: accountId, description: 'Conta', invoice_due: '2026-12-07' })
    expect(r.error).not.toBeNull()
  })
  it('lote de importação aceita xlsx', async () => {
    const r = await eduardo.from('import_batches').insert({ card_id: cardId, format: 'xlsx', bank: 'Itaú', row_count: 1 })
    expect(r.error).toBeNull()
  })
})

describe('ordem do Início', () => {
  it('cada um grava e lê só a própria ordem; chave inválida é recusada', async () => {
    const camila = await signIn('camila')
    expect((await eduardo.from('user_preferences').upsert({ home_order: ['faturas', 'saldo'] }, { onConflict: 'owner_id' })).error).toBeNull()
    const mine = await eduardo.from('user_preferences').select('home_order').single<{ home_order: string[] }>()
    expect(mine.data?.home_order).toEqual(['faturas', 'saldo'])
    const theirs = await camila.from('user_preferences').select('home_order')
    expect(theirs.data).toEqual([])
    expect((await eduardo.from('user_preferences').upsert({ home_order: [''] }, { onConflict: 'owner_id' })).error).not.toBeNull()
  })
})
