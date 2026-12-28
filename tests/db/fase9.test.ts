/** Fase 9 — fatura pelo vencimento do banco; ordem do Início. */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetFixtures, signIn, sql } from './helpers'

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

describe('aparelhos para lembretes', () => {
  it('cada um vê e apaga só os próprios; configuração do servidor fora do alcance', async () => {
    const camila = await signIn('camila')
    const sub = { endpoint: 'https://push.example.com/abc', p256dh: 'B'.repeat(80), auth: 'a'.repeat(16) }
    expect((await eduardo.from('push_subscriptions').insert(sub)).error).toBeNull()
    expect((await camila.from('push_subscriptions').select('id')).data).toEqual([])
    expect((await eduardo.from('push_subscriptions').select('endpoint')).data).toEqual([{ endpoint: sub.endpoint }])
    expect((await eduardo.from('push_subscriptions').insert({ ...sub, endpoint: 'http://inseguro' })).error).not.toBeNull()
    const db = sql()
    try {
      const owner = await db`select owner_id from financas.push_subscriptions where endpoint = ${sub.endpoint}`
      const cfg = await db`select has_table_privilege('authenticated', 'financas_private.push_config', 'select') as a, has_table_privilege('anon', 'financas_private.push_config', 'select') as b`
      expect(cfg[0]).toEqual({ a: false, b: false })
      expect(owner.length).toBe(1)
    } finally { await db.end() }
  })
})
