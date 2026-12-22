/** Fase 4 — acerto da casa: Pix de acerto e fechamento mensal. */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { anonClient, resetFixtures, signIn, type TestUser } from './helpers'

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient

async function one<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await p
  if (error) throw error
  if (data === null || data === undefined) throw new Error('sem dados')
  return data
}

async function account(c: SupabaseClient): Promise<string> {
  return (await one(c.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking' })
    .select('id').single<{ id: string }>())).id
}

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
  const [ae, ac] = await Promise.all([account(eduardo), account(camila)])
  await one(eduardo.from('transactions').insert({ kind: 'expense', scope: 'household', date: '2026-11-10', amount_cents: 10001, description: 'Mercado', account_id: ae }).select())
  await one(camila.from('transactions').insert({ kind: 'expense', scope: 'household', date: '2026-11-12', amount_cents: 2000, description: 'Farmácia', account_id: ac }).select())
})

describe('Pix de acerto', () => {
  let pix: string

  it('membro registra; os dois veem; intruso e anônimo não', async () => {
    pix = (await one(camila.from('household_settlements').insert({ from_id: ids.camila, to_id: ids.eduardo, amount_cents: 4000, date: '2026-12-01' })
      .select('id, created_by').single<{ id: string; created_by: string }>())).id
    expect(await one(eduardo.from('household_settlements').select('id'))).toHaveLength(1)
    expect(await one(intruso.from('household_settlements').select('id'))).toEqual([])
    const { data } = await anonClient().from('household_settlements').select('id')
    expect(data ?? []).toEqual([])
  })

  it('autor é sempre quem está logado (não dá para registrar em nome do outro)', async () => {
    const row = await one(camila.from('household_settlements')
      .insert({ from_id: ids.camila, to_id: ids.eduardo, amount_cents: 1, date: '2026-12-01', created_by: ids.eduardo })
      .select('created_by').single<{ created_by: string }>())
    expect(row.created_by).toBe(ids.camila)
  })

  it('só entre membros da casa; intruso não registra', async () => {
    const a = await camila.from('household_settlements').insert({ from_id: ids.intruso, to_id: ids.eduardo, amount_cents: 1, date: '2026-12-01' })
    const b = await intruso.from('household_settlements').insert({ from_id: ids.intruso, to_id: ids.eduardo, amount_cents: 1, date: '2026-12-01' })
    const c = await camila.from('household_settlements').insert({ from_id: ids.camila, to_id: ids.camila, amount_cents: 1, date: '2026-12-01' })
    expect(a.error).not.toBeNull()
    expect(b.error).not.toBeNull()
    expect(c.error).not.toBeNull()
  })

  it('só quem registrou desfaz; ninguém altera', async () => {
    expect(await one(eduardo.from('household_settlements').delete().eq('id', pix).select())).toEqual([])
    const upd = await camila.from('household_settlements').update({ amount_cents: 1 }).eq('id', pix).select()
    expect(upd.error).not.toBeNull()
    expect(await one(camila.from('household_settlements').delete().eq('id', pix).select())).toHaveLength(1)
  })
})

describe('fechamento do mês', () => {
  it('a foto é calculada pelo servidor, ignorando números enviados pelo cliente', async () => {
    const row = await one(camila.from('household_months')
      .insert({ month: '2026-11', paid: { [ids.camila]: 999999 }, total_cents: 1 })
      .select('paid, total_cents, closed_by').single<{ paid: Record<string, number>; total_cents: number; closed_by: string }>())
    expect(row.total_cents).toBe(12001)
    expect(row.paid).toEqual({ [ids.eduardo]: 10001, [ids.camila]: 2000 })
    expect(row.closed_by).toBe(ids.camila)
    expect(await one(eduardo.from('household_months').select('month'))).toEqual([{ month: '2026-11' }])
  })

  it('não fecha duas vezes, nem mês em andamento, nem por intruso', async () => {
    expect((await eduardo.from('household_months').insert({ month: '2026-11' })).error).not.toBeNull()
    expect((await eduardo.from('household_months').insert({ month: '2099-01' })).error).not.toBeNull()
    expect((await intruso.from('household_months').insert({ month: '2026-10' })).error).not.toBeNull()
    expect(await one(intruso.from('household_months').select('month'))).toEqual([])
  })

  it('não dá para reescrever o fechamento; só quem fechou reabre (no mesmo dia)', async () => {
    expect((await camila.from('household_months').update({ total_cents: 1 }).eq('month', '2026-11').select()).error).not.toBeNull()
    expect(await one(eduardo.from('household_months').delete().eq('month', '2026-11').select())).toEqual([])
    expect(await one(camila.from('household_months').delete().eq('month', '2026-11').select())).toHaveLength(1)
  })
})
