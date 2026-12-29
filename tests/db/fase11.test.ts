/** Limites do cartão e da conta (pessoais, como o resto do cartão e da conta). */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetFixtures, signIn } from './helpers'

let eduardo: SupabaseClient
let camila: SupabaseClient

beforeAll(async () => {
  await resetFixtures()
  ;[eduardo, camila] = await Promise.all([signIn('eduardo'), signIn('camila')])
})

describe('limites', () => {
  it('cartão e conta guardam o limite (vazio = não informado); negativo é recusado', async () => {
    const acc = await eduardo.from('accounts').insert({ institution: 'Banco', nickname: 'Conta', type: 'checking', reference_balance_cents: 0, reference_date: '2026-12-01' })
      .select('id, overdraft_limit_cents').single<{ id: string; overdraft_limit_cents: number | null }>()
    expect(acc.error).toBeNull()
    expect(acc.data?.overdraft_limit_cents).toBeNull()
    const card = await eduardo.from('cards').insert({ institution: 'Banco', nickname: 'Cartão', closing_day: 28, due_day: 6, credit_limit_cents: 500000 })
      .select('id, credit_limit_cents').single<{ id: string; credit_limit_cents: number }>()
    expect(card.data?.credit_limit_cents).toBe(500000)
    expect((await eduardo.from('accounts').update({ overdraft_limit_cents: 300000 }).eq('id', acc.data?.id ?? '').select('overdraft_limit_cents').single()).data)
      .toEqual({ overdraft_limit_cents: 300000 })
    expect((await eduardo.from('cards').update({ credit_limit_cents: -1 }).eq('id', card.data?.id ?? '')).error).not.toBeNull()
    expect((await eduardo.from('accounts').update({ overdraft_limit_cents: -1 }).eq('id', acc.data?.id ?? '')).error).not.toBeNull()
    // A Camila (sem permissão) não vê o cartão nem a conta dele, nem o limite
    expect((await camila.from('cards').select('credit_limit_cents')).data).toEqual([])
    expect((await camila.from('accounts').select('overdraft_limit_cents')).data).toEqual([])
  })
})
