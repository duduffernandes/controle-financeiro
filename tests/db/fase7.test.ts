/** Fase 7 — cópia, restauração e exclusão dos próprios dados. */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetFixtures, signIn, type TestUser } from './helpers'
import { deleteMyData, exportBackup, fetchMyData, previewRestore, runRestore } from '../../src/backup/io'
import { parseBackup } from '../../src/backup/format'

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient

async function seed(c: SupabaseClient, tag: string) {
  const cats = (await c.from('categories').select('id, name')).data as { id: string; name: string }[]
  const mercado = cats.find((x) => x.name === 'Mercado')?.id
  const acc = (await c.from('accounts').insert({ institution: 'Banco', nickname: `Conta ${tag}`, type: 'checking', reference_balance_cents: 1000, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()).data
  const card = (await c.from('cards').insert({ institution: 'Banco', nickname: `Cartão ${tag}`, closing_day: 3, due_day: 10, payment_account_id: acc?.id }).select('id').single<{ id: string }>()).data
  const r = await c.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: '2026-11-01', amount_cents: 1000, description: `Pessoal ${tag}`, account_id: acc?.id, category_id: mercado },
    { kind: 'expense', scope: 'household', date: '2026-11-02', amount_cents: 2000, description: `Casa ${tag}`, card_id: card?.id, category_id: mercado },
  ])
  if (r.error) throw r.error
  const g = (await c.from('goals').insert({ scope: 'personal', name: `Meta ${tag}`, target_cents: 100000 }).select('id').single<{ id: string }>()).data
  await c.from('goal_contributions').insert({ goal_id: g?.id, date: '2026-11-03', amount_cents: 500 })
  await c.from('bills').insert({ scope: 'household', description: `Aluguel ${tag}`, amount_cents: 100000, first_due: '2026-11-05', recurrence: 'monthly' })
}
const counts = async (c: SupabaseClient, me: string) => {
  const d = await fetchMyData(c, me)
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.length]))
}

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila] = await Promise.all([signIn('eduardo'), signIn('camila')])
  await seed(camila, 'C')
  await seed(eduardo, 'E')
})

describe('seus dados', () => {
  it('a cópia da Camila não leva nada pessoal do Eduardo', async () => {
    const b = await exportBackup(camila, ids.camila)
    const text = JSON.stringify(b)
    expect(text).toContain('Pessoal C')
    expect(text).not.toContain('Pessoal E')
    expect(text).not.toContain('Meta E')
    expect(text).not.toContain('Conta E')
  })

  it('exportar → excluir → restaurar volta tudo; restaurar de novo não duplica', async () => {
    const before = await counts(camila, ids.camila)
    const file = JSON.stringify(await exportBackup(camila, ids.camila))

    await deleteMyData(camila, ids.camila)
    const after = await counts(camila, ids.camila)
    expect(after.transactions).toBe(0)
    expect(after.accounts).toBe(0)
    expect(after.goals).toBe(0) // a meta pessoal some
    expect(after.bills).toBe(before.bills) // contas da Casa ficam
    // Os dados do Eduardo não foram tocados
    expect((await counts(eduardo, ids.eduardo)).transactions).toBe(2)

    const parsed = parseBackup(file)
    if (!parsed.ok) throw new Error(parsed.error)
    const plan = await previewRestore(camila, ids.camila, parsed.backup)
    expect(plan.notYours).toBe(0)
    await runRestore(camila, plan)
    expect(await counts(camila, ids.camila)).toEqual(before)

    const again = await previewRestore(camila, ids.camila, parsed.backup)
    expect(Object.values(again.insert).flat()).toEqual([])
  })

  it('a cópia de um não entra na conta do outro', async () => {
    const parsed = parseBackup(JSON.stringify(await exportBackup(camila, ids.camila)))
    if (!parsed.ok) throw new Error(parsed.error)
    const plan = await previewRestore(eduardo, ids.eduardo, parsed.backup)
    expect(Object.values(plan.insert).flat()).toEqual([])
  })
})
