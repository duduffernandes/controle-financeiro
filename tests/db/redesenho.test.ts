/** Redesenho: preferências novas (clima, avisos, cópia), uso das regras e mover subcategoria. */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetFixtures, signIn, type TestUser } from './helpers'

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient
let hid: string

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
  hid = (await eduardo.from('household_members').select('household_id').eq('user_id', ids.eduardo).single<{ household_id: string }>()).data?.household_id ?? ''
})
const newCat = async (v: object) => (await eduardo.from('categories').insert({ household_id: hid, ...v }).select('id').single<{ id: string }>()).data?.id ?? ''

describe('preferências novas', () => {
  it('cada um grava e lê só as suas', async () => {
    const r = await eduardo.from('user_preferences').upsert({
      weather_city: 'Cidade Exemplo', muted_notices: ['import'], seen_notices: ['bill:x|2026-12-28'], last_backup_at: '2026-12-01T10:00:00Z',
    }, { onConflict: 'owner_id' }).select('weather_city, muted_notices, seen_notices, last_backup_at').single()
    expect(r.error).toBeNull()
    expect(r.data).toMatchObject({ weather_city: 'Cidade Exemplo', muted_notices: ['import'], seen_notices: ['bill:x|2026-12-28'] })
    expect((await camila.from('user_preferences').select('weather_city').eq('owner_id', ids.eduardo)).data).toEqual([])
    expect((await intruso.from('user_preferences').select('weather_city')).data).toEqual([])
  })
  it('recusa cidade vazia ou longa, chaves vazias e listas grandes', async () => {
    const up = (v: object) => camila.from('user_preferences').upsert(v, { onConflict: 'owner_id' })
    expect((await up({ weather_city: '' })).error).not.toBeNull()
    expect((await up({ weather_city: 'x'.repeat(81) })).error).not.toBeNull()
    expect((await up({ muted_notices: [''] })).error).not.toBeNull()
    expect((await up({ seen_notices: ['x'.repeat(81)] })).error).not.toBeNull()
    expect((await up({ seen_notices: Array.from({ length: 301 }, (_, i) => `k${i}`) })).error).not.toBeNull()
    expect((await up({ dismissed: Array.from({ length: 500 }, (_, i) => `rule:k${i}`) })).error).toBeNull()
    expect((await up({ dismissed: Array.from({ length: 501 }, (_, i) => `rule:k${i}`) })).error).not.toBeNull()
  })
})

describe('uso das regras', () => {
  it('o dono atualiza contagem e último uso; o outro não vê', async () => {
    const category_id = await newCat({ name: 'Regra exemplo', kind: 'expense' })
    const r = await eduardo.from('category_rules').insert({ household_id: hid, pattern: 'LOJA EXEMPLO', category_id, scope: 'personal' }).select('id, use_count, last_used_at').single<{ id: string; use_count: number; last_used_at: string | null }>()
    expect(r.error).toBeNull()
    expect(r.data).toMatchObject({ use_count: 0, last_used_at: null })
    const u = await eduardo.from('category_rules').update({ use_count: 3, last_used_at: '2026-12-29T12:00:00Z' }).eq('id', r.data?.id ?? '').select('use_count').single<{ use_count: number }>()
    expect(u.data?.use_count).toBe(3)
    expect((await eduardo.from('category_rules').update({ use_count: -1 }).eq('id', r.data?.id ?? '')).error).not.toBeNull()
    expect((await camila.from('category_rules').select('id').eq('id', r.data?.id ?? '')).data).toEqual([])
  })
})

describe('regra lembra o tipo (ideia 7)', () => {
  it('aceita só o tipo; transferência e pagamento de fatura sem categoria; recusa regra vazia e tipo inválido', async () => {
    const category_id = await newCat({ name: 'Regra tipo exemplo', kind: 'expense' })
    const ins = (v: object) => eduardo.from('category_rules').insert({ household_id: hid, ...v }).select('kind, category_id').single<{ kind: string | null; category_id: string | null }>()
    const t = await ins({ pattern: 'PIX TRANSF EXEMPLO', kind: 'transfer' })
    expect(t.error).toBeNull()
    expect(t.data).toEqual({ kind: 'transfer', category_id: null })
    expect((await ins({ pattern: 'PIX QRS EXEMPLO', kind: 'expense', category_id })).error).toBeNull()
    expect((await ins({ pattern: 'SEM NADA EXEMPLO' })).error).not.toBeNull()
    expect((await ins({ pattern: 'TIPO RUIM EXEMPLO', kind: 'settlement', category_id })).error).not.toBeNull()
    expect((await ins({ pattern: 'TRANSF COM CAT EXEMPLO', kind: 'transfer', category_id })).error).not.toBeNull()
    expect((await camila.from('category_rules').select('id').eq('pattern', 'pix transf exemplo')).data).toEqual([])
  })
})

describe('mover subcategoria', () => {
  it('muda o grupo e os lançamentos continuam ligados; recusa tipo diferente e nome repetido', async () => {
    const g1 = await newCat({ name: 'Grupo A exemplo', kind: 'expense' })
    const g2 = await newCat({ name: 'Grupo B exemplo', kind: 'expense' })
    const gi = await newCat({ name: 'Grupo entrada exemplo', kind: 'income' })
    const sub = await newCat({ name: 'Sub exemplo', kind: 'expense', parent_id: g1 })
    const dup = await newCat({ name: 'Sub exemplo', kind: 'expense', parent_id: g2 })
    expect(dup).not.toBe('')
    const acc = (await eduardo.from('accounts').insert({ institution: 'Banco', nickname: 'Conta', type: 'checking', reference_balance_cents: 0, reference_date: '2026-12-01' }).select('id').single<{ id: string }>()).data?.id
    const tx = (await eduardo.from('transactions').insert({ kind: 'expense', scope: 'personal', date: '2026-12-10', amount_cents: 1000, account_id: acc, description: 'Compra exemplo', category_id: sub }).select('id').single<{ id: string }>()).data?.id
    // nome repetido no destino
    expect((await eduardo.from('categories').update({ parent_id: g2 }).eq('id', sub)).error).not.toBeNull()
    // tipo diferente
    expect((await eduardo.from('categories').update({ parent_id: gi }).eq('id', sub)).error).not.toBeNull()
    expect((await eduardo.from('categories').update({ name: 'Outra sub exemplo' }).eq('id', dup)).error).toBeNull()
    const ok = await eduardo.from('categories').update({ parent_id: g2 }).eq('id', sub).select('parent_id').single<{ parent_id: string }>()
    expect(ok.error).toBeNull()
    expect(ok.data?.parent_id).toBe(g2)
    expect((await eduardo.from('transactions').select('category_id').eq('id', tx ?? '').single<{ category_id: string }>()).data?.category_id).toBe(sub)
  })
})
