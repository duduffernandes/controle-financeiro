/** Fase 6 — decisões sobre sugestões são só de quem decidiu. */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { anonClient, resetFixtures, signIn, type TestUser } from './helpers'

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
})

const row = (key: string, extra = {}) => ({ view: 'household', key, status: 'doing', title: 'Teste', started_on: '2026-12-01', baseline_cents: 3990, ...extra })

describe('suggestion_actions', () => {
  it('cada um vê só as próprias decisões, mesmo de sugestões da Casa', async () => {
    const r = await camila.from('suggestion_actions').insert(row('recorrente:netflix')).select('owner_id').single<{ owner_id: string }>()
    expect(r.error).toBeNull()
    expect(r.data?.owner_id).toBe(ids.camila)
    for (const c of [eduardo, intruso]) expect((await c.from('suggestion_actions').select('id')).data).toEqual([])
    const anon = await anonClient().from('suggestion_actions').select('id')
    expect(anon.error !== null || (anon.data ?? []).length === 0).toBe(true)
  })
  it('não dá para decidir em nome de outra pessoa nem trocar o dono', async () => {
    const r = await eduardo.from('suggestion_actions').insert(row('x', { owner_id: ids.camila })).select('owner_id').single<{ owner_id: string }>()
    expect(r.data?.owner_id).toBe(ids.eduardo) // forçado para quem decidiu
    const up = await eduardo.from('suggestion_actions').update({ owner_id: ids.camila }).eq('key', 'x').select()
    expect(up.error).not.toBeNull()
    // Eduardo não altera nem apaga a decisão da Camila
    expect((await eduardo.from('suggestion_actions').update({ status: 'ignored' }).eq('key', 'recorrente:netflix').select()).data).toEqual([])
    expect((await eduardo.from('suggestion_actions').delete().eq('key', 'recorrente:netflix').select()).data).toEqual([])
  })
  it('intruso (sem casa) não grava; adiar exige data', async () => {
    expect((await intruso.from('suggestion_actions').insert(row('y'))).error).not.toBeNull()
    expect((await camila.from('suggestion_actions').insert(row('z', { status: 'snoozed' }))).error).not.toBeNull()
  })
})
