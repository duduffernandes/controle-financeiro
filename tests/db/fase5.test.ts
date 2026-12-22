/** Fase 5 — planejamento: pessoal é privado; Casa é dos dois; filhas herdam do pai. */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { anonClient, enrollTotp, resetFixtures, signIn, type TestUser } from './helpers'

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient
let mercado: string

async function one<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await p
  if (error) throw error
  if (data === null || data === undefined) throw new Error('sem dados')
  return data
}
const idOf = async (p: PromiseLike<{ data: { id: string } | null; error: unknown }>) => (await one(p)).id

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
  const cats = (await one(camila.from('categories').select('id, name'))) as { id: string; name: string }[]
  mercado = cats.find((c) => c.name === 'Mercado')?.id ?? ''
})

const TABLES = ['budgets', 'bills', 'bill_payments', 'goals', 'goal_contributions'] as const

describe('planejamento', () => {
  let camilaBill: string
  let houseBill: string
  let camilaGoal: string

  it('pessoal da Camila: Eduardo sem aal2, intruso e anônimo não veem nada', async () => {
    await one(camila.from('budgets').insert({ scope: 'personal', category_id: mercado, limit_cents: 80000 }).select())
    camilaBill = await idOf(camila.from('bills').insert({ scope: 'personal', description: 'Academia', amount_cents: 12000, first_due: '2026-12-10', recurrence: 'monthly' }).select('id').single<{ id: string }>())
    camilaGoal = await idOf(camila.from('goals').insert({ scope: 'personal', name: 'Viagem', target_cents: 500000 }).select('id').single<{ id: string }>())
    await one(camila.from('bill_payments').insert({ bill_id: camilaBill, due_date: '2026-12-10', paid_on: '2026-12-09', amount_cents: 12000 }).select())
    await one(camila.from('goal_contributions').insert({ goal_id: camilaGoal, date: '2026-12-01', amount_cents: 10000 }).select())
    for (const c of [eduardo, intruso]) {
      for (const t of TABLES) expect(await one(c.from(t).select('id'))).toEqual([])
    }
    // Anônimo nem tem permissão na tabela
    for (const t of TABLES) {
      const { data, error } = await anonClient().from(t).select('id')
      expect(error !== null || (data ?? []).length === 0).toBe(true)
    }
  })

  it('Casa: os dois veem e editam; intruso não', async () => {
    houseBill = await idOf(eduardo.from('bills').insert({ scope: 'household', description: 'Aluguel', amount_cents: 250000, first_due: '2026-12-05', recurrence: 'monthly', payer_id: ids.eduardo })
      .select('id').single<{ id: string }>())
    await one(eduardo.from('goals').insert({ scope: 'household', name: 'Sofá novo', target_cents: 300000 }).select())
    expect(await one(camila.from('bills').select('description').eq('scope', 'household'))).toEqual([{ description: 'Aluguel' }])
    await one(camila.from('bill_payments').insert({ bill_id: houseBill, due_date: '2026-12-05', paid_on: '2026-12-05', amount_cents: 250000 }).select())
    expect(await one(eduardo.from('bill_payments').select('due_date'))).toEqual([{ due_date: '2026-12-05' }])
    expect(await one(camila.from('bills').update({ amount_cents: 260000 }).eq('id', houseBill).select('amount_cents'))).toEqual([{ amount_cents: 260000 }])
    expect(await one(intruso.from('bills').select('id'))).toEqual([])
    expect((await intruso.from('bill_payments').insert({ bill_id: houseBill, due_date: '2027-01-05', paid_on: '2027-01-05', amount_cents: 1 })).error).not.toBeNull()
  })

  it('não dá para trocar Pessoal/Casa nem o dono depois de criado', async () => {
    const r = await camila.from('bills').update({ scope: 'household' }).eq('id', camilaBill).select()
    expect(r.error).not.toBeNull()
    const r2 = await camila.from('goals').update({ owner_id: ids.eduardo }).eq('id', camilaGoal).select()
    expect(r2.error).not.toBeNull()
  })

  it('conta da Casa não aceita cartão (não revela o cartão de ninguém); pessoal só com cartão próprio', async () => {
    const card = await idOf(eduardo.from('cards').insert({ institution: 'B', nickname: 'Cartão', closing_day: 3, due_day: 10 }).select('id').single<{ id: string }>())
    expect((await eduardo.from('bills').insert({ scope: 'household', description: 'x', amount_cents: 1, first_due: '2026-12-01', card_id: card })).error).not.toBeNull()
    expect((await camila.from('bills').insert({ scope: 'personal', description: 'x', amount_cents: 1, first_due: '2026-12-01', card_id: card })).error).not.toBeNull()
    expect((await eduardo.from('bills').insert({ scope: 'personal', description: 'Streaming', amount_cents: 3990, first_due: '2026-12-01', card_id: card })).error).toBeNull()
  })

  it('pessoal criado "em nome" de outra pessoa sem permissão é recusado', async () => {
    const r = await eduardo.from('goals').insert({ scope: 'personal', owner_id: ids.camila, name: 'x', target_cents: 1 })
    expect(r.error).not.toBeNull()
  })

  it('pagamento/aporte herdam o escopo do pai, não o que o cliente manda', async () => {
    const row = await one(camila.from('goal_contributions').insert({ goal_id: camilaGoal, date: '2026-12-02', amount_cents: 500, scope: 'household', owner_id: null })
      .select('scope, owner_id').single<{ scope: string; owner_id: string }>())
    expect(row).toEqual({ scope: 'personal', owner_id: ids.camila })
  })

  it('Eduardo com aal2 (permissão de leitura) vê o pessoal da Camila, mas não edita', async () => {
    await enrollTotp(eduardo)
    expect(await one(eduardo.from('goals').select('name').eq('scope', 'personal').eq('owner_id', ids.camila))).toEqual([{ name: 'Viagem' }])
    expect(await one(eduardo.from('bills').update({ amount_cents: 1 }).eq('id', camilaBill).select())).toEqual([])
    expect((await eduardo.from('goal_contributions').insert({ goal_id: camilaGoal, date: '2026-12-03', amount_cents: 1 })).error).not.toBeNull()
  })
})
