/** Rodada 2 — entradas previstas (pessoais) e sugestões recusadas (por login). */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { anonClient, enrollTotp, resetFixtures, signIn, type TestUser } from './helpers'

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient
let eduAccount: string
let camilaAccount: string

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
  const base = { institution: 'Banco', nickname: 'Conta', type: 'checking', reference_balance_cents: 0, reference_date: '2026-12-01' }
  eduAccount = (await eduardo.from('accounts').insert(base).select('id').single<{ id: string }>()).data?.id ?? ''
  camilaAccount = (await camila.from('accounts').insert(base).select('id').single<{ id: string }>()).data?.id ?? ''
})

describe('entradas previstas', () => {
  let camilaPlan = ''
  it('criar para a Camila sem permissão de editar é recusado', async () => {
    expect((await eduardo.from('income_plans').insert({ description: 'X', amount_cents: 100, day: 5, owner_id: ids.camila })).error).not.toBeNull()
  })
  it('cada um cria e lê a sua; o dono padrão é quem está logado', async () => {
    const r = await eduardo.from('income_plans').insert({ description: 'Salário', amount_cents: 100000, day: 5, account_id: eduAccount })
      .select('owner_id, varies, archived').single()
    expect(r.error).toBeNull()
    expect(r.data).toEqual({ owner_id: ids.eduardo, varies: false, archived: false })
    const c = await camila.from('income_plans').insert({ description: 'Freela', amount_cents: 50000, day: 31, varies: true }).select('id').single<{ id: string }>()
    expect(c.error).toBeNull()
    camilaPlan = c.data?.id ?? ''
  })
  it('a Camila não vê a do Eduardo; intruso e anônimo não veem nada', async () => {
    expect((await camila.from('income_plans').select('description')).data).toEqual([{ description: 'Freela' }])
    expect((await intruso.from('income_plans').select('id')).data).toEqual([])
    expect((await anonClient().from('income_plans').select('id')).data ?? []).toEqual([])
  })
  it('conta de outra pessoa, dia fora de 1–31 e valor zero são recusados', async () => {
    expect((await eduardo.from('income_plans').insert({ description: 'X', amount_cents: 100, day: 5, account_id: camilaAccount })).error).not.toBeNull()
    expect((await eduardo.from('income_plans').insert({ description: 'X', amount_cents: 100, day: 32 })).error).not.toBeNull()
    expect((await eduardo.from('income_plans').insert({ description: 'X', amount_cents: 0, day: 5 })).error).not.toBeNull()
  })
  it('Eduardo com aal2 (permissão de leitura) vê a da Camila, mas não edita', async () => {
    await enrollTotp(eduardo)
    expect((await eduardo.from('income_plans').select('description').eq('owner_id', ids.camila)).data).toEqual([{ description: 'Freela' }])
    expect((await eduardo.from('income_plans').update({ amount_cents: 1 }).eq('id', camilaPlan).select()).data).toEqual([])
  })
})

describe('sugestões recusadas', () => {
  it('grava a lista; chave vazia ou longa é recusada; o outro não vê', async () => {
    expect((await camila.from('user_preferences').upsert({ dismissed: ['income:salario|5', 'bill:academia'] }, { onConflict: 'owner_id' })).error).toBeNull()
    expect((await camila.from('user_preferences').select('dismissed').single<{ dismissed: string[] }>()).data?.dismissed).toEqual(['income:salario|5', 'bill:academia'])
    expect((await camila.from('user_preferences').upsert({ dismissed: ['x'.repeat(81)] }, { onConflict: 'owner_id' })).error).not.toBeNull()
    expect((await camila.from('user_preferences').upsert({ dismissed: [''] }, { onConflict: 'owner_id' })).error).not.toBeNull()
    expect((await intruso.from('user_preferences').select('dismissed')).data).toEqual([])
  })
})
