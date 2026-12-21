/** Fase 3 — importação: duplicidade garantida pelo banco, desfazer lote e privacidade. */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetFixtures, signIn, anonClient, type TestUser } from './helpers'

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient
let account: string
let mercado: string
const FP = (n: number) => n.toString(16).padStart(64, '0')

async function one<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await p
  if (error) throw error
  if (data === null || data === undefined) throw new Error('sem dados')
  return data
}

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
  account = (await one(eduardo.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking' })
    .select('id').single<{ id: string }>())).id
  const cats = await one(eduardo.from('categories').select('id, name'))
  mercado = (cats as { id: string; name: string }[]).find((c) => c.name === 'Mercado')?.id ?? ''
})

describe('importação', () => {
  let batch: string

  it('cria lote e lançamentos; a mesma impressão digital não entra duas vezes', async () => {
    batch = (await one(eduardo.from('import_batches').insert({ account_id: account, format: 'ofx', bank: 'Fictício', row_count: 2 })
      .select('id').single<{ id: string }>())).id
    const rows = [1, 2].map((n) => ({
      kind: 'expense', date: '2026-03-0' + n, amount_cents: 1000 * n, description: `Compra ${n}`,
      account_id: account, import_batch_id: batch, fingerprint: FP(n), external_id: `F${n}`,
      scope: n === 2 ? 'household' : 'personal', category_id: mercado,
    }))
    await one(eduardo.from('transactions').insert(rows).select())
    // Inserção direta repetida é recusada pelo banco
    const dup = await eduardo.from('transactions').insert(rows.slice(0, 1))
    expect(dup.error).not.toBeNull()
    // Upsert ignorando duplicados (como o app faz) insere zero
    const again = await one(eduardo.from('transactions')
      .upsert(rows, { onConflict: 'owner_id,fingerprint', ignoreDuplicates: true }).select())
    expect(again).toEqual([])
    const all = await one(eduardo.from('transactions').select('id').eq('import_batch_id', batch))
    expect(all).toHaveLength(2)
    expect(await one(camila.from('household_expenses').select('description'))).toEqual([{ description: 'Compra 2' }])
  })

  it('impressão digital precisa ter o formato certo', async () => {
    const { error } = await eduardo.from('transactions').insert({
      kind: 'expense', date: '2026-03-05', amount_cents: 1, description: 'x', account_id: account, fingerprint: 'abc',
    })
    expect(error).not.toBeNull()
  })

  it('Camila e intruso não veem lotes, regras nem modelos do Eduardo', async () => {
    await one(eduardo.from('category_rules').insert({ pattern: 'padaria exemplo', category_id: mercado }).select())
    await one(eduardo.from('import_templates').insert({ name: 'Meu banco', config: { delimiter: ';' } }).select())
    for (const c of [camila, intruso]) {
      expect(await one(c.from('import_batches').select('*'))).toEqual([])
      expect(await one(c.from('category_rules').select('*'))).toEqual([])
      expect(await one(c.from('import_templates').select('*'))).toEqual([])
    }
    const { data } = await anonClient().from('import_batches').select('*')
    expect(data ?? []).toEqual([])
  })

  it('ninguém cria lote ou lançamento em lote de outra pessoa', async () => {
    const a = await camila.from('import_batches').insert({ account_id: account, format: 'ofx' })
    const b = await camila.from('transactions').insert({
      kind: 'expense', date: '2026-03-05', amount_cents: 1, description: 'x', import_batch_id: batch,
      account_id: (await one(camila.from('accounts').insert({ institution: 'B', nickname: 'C', type: 'checking' })
        .select('id').single<{ id: string }>())).id,
    })
    expect(a.error).not.toBeNull()
    expect(b.error).not.toBeNull()
  })

  it('desfazer a importação apaga os lançamentos do lote e o gasto da casa', async () => {
    await one(eduardo.from('import_batches').delete().eq('id', batch).select())
    expect(await one(eduardo.from('transactions').select('id').eq('import_batch_id', batch))).toEqual([])
    expect(await one(camila.from('household_expenses').select('*'))).toEqual([])
  })

  it('Camila não apaga lote do Eduardo', async () => {
    const b2 = (await one(eduardo.from('import_batches').insert({ account_id: account, format: 'csv' })
      .select('id').single<{ id: string }>())).id
    const del = await one(camila.from('import_batches').delete().eq('id', b2).select())
    expect(del).toEqual([])
    expect(await one(eduardo.from('import_batches').select('id').eq('id', b2))).toHaveLength(1)
    void ids
  })
})
