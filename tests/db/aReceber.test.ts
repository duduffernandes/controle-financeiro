/** A receber: pessoas de cada login, pessoa no lançamento e na regra (dados fictícios). */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resetFixtures, signIn, type TestUser } from './helpers'

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient
let hid: string
let acc: string
let mae: string
let daCamila: string

const one = async <T>(q: PromiseLike<{ data: unknown; error: unknown }>) => (await q).data as T

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
  hid = (await eduardo.from('household_members').select('household_id').eq('user_id', ids.eduardo).single<{ household_id: string }>()).data?.household_id ?? ''
  acc = (await one<{ id: string }>(eduardo.from('accounts').insert({ institution: 'Banco', nickname: 'Conta', type: 'checking', reference_balance_cents: 0, reference_date: '2026-12-01' }).select('id').single())).id
  mae = (await one<{ id: string }>(eduardo.from('people').insert({ name: 'Mãe Exemplo', color: 'pink' }).select('id').single())).id
  daCamila = (await one<{ id: string }>(camila.from('people').insert({ name: 'Pessoa Exemplo' }).select('id').single())).id
})

const tx = (v: object) => eduardo.from('transactions').insert({ scope: 'personal', date: '2026-12-10', account_id: acc, description: 'Farmácia exemplo', ...v }).select('person_id, person_cents').single()

describe('pessoas', () => {
  it('o dono cria, renomeia, troca a cor e arquiva', async () => {
    const r = await eduardo.from('people').insert({ name: 'Irmã Exemplo', color: 'teal' }).select('id, name, color, archived').single<{ id: string; name: string; color: string; archived: boolean }>()
    expect(r.error).toBeNull()
    expect(r.data).toMatchObject({ name: 'Irmã Exemplo', color: 'teal', archived: false })
    const u = await eduardo.from('people').update({ name: 'Irmã Exemplo 2', color: 'lime', archived: true }).eq('id', r.data?.id ?? '').select('name, color, archived').single()
    expect(u.data).toEqual({ name: 'Irmã Exemplo 2', color: 'lime', archived: true })
  })
  it('a Camila e o intruso não veem as pessoas do Eduardo', async () => {
    expect((await camila.from('people').select('id').eq('id', mae)).data).toEqual([])
    expect((await intruso.from('people').select('id')).data).toEqual([])
    expect((await eduardo.from('people').select('id').eq('id', daCamila)).data).toEqual([])
  })
  it('recusa nome repetido (sem diferenciar maiúsculas), vazio, longo e cor inválida', async () => {
    expect((await eduardo.from('people').insert({ name: 'mãe exemplo' })).error).not.toBeNull()
    expect((await eduardo.from('people').insert({ name: '  ' })).error).not.toBeNull()
    expect((await eduardo.from('people').insert({ name: 'x'.repeat(41) })).error).not.toBeNull()
    expect((await eduardo.from('people').insert({ name: 'Cor ruim', color: 'gold' })).error).not.toBeNull()
  })
  it('ninguém cria pessoa para outro dono', async () => {
    expect((await camila.from('people').insert({ name: 'Falsa', owner_id: ids.eduardo })).error).not.toBeNull()
  })
})

describe('pessoa no lançamento', () => {
  it('gasto pessoal inteiro ou com parte é aceito', async () => {
    expect((await tx({ kind: 'expense', amount_cents: 18640, person_id: mae })).data).toEqual({ person_id: mae, person_cents: null })
    expect((await tx({ kind: 'expense', amount_cents: 23000, person_id: mae, person_cents: 8000 })).data).toEqual({ person_id: mae, person_cents: 8000 })
    expect((await tx({ kind: 'refund', amount_cents: 1000, person_id: mae })).error).toBeNull()
  })
  it('recusa parte maior que o valor, parte sem pessoa e parte zero', async () => {
    expect((await tx({ kind: 'expense', amount_cents: 1000, person_id: mae, person_cents: 1001 })).error).not.toBeNull()
    expect((await tx({ kind: 'expense', amount_cents: 1000, person_cents: 500 })).error).not.toBeNull()
    expect((await tx({ kind: 'expense', amount_cents: 1000, person_id: mae, person_cents: 0 })).error).not.toBeNull()
  })
  it('recusa pessoa em gasto da Casa, em receita e pessoa de outro dono', async () => {
    expect((await tx({ kind: 'expense', scope: 'household', amount_cents: 1000, person_id: mae })).error).not.toBeNull()
    expect((await tx({ kind: 'income', amount_cents: 1000, person_id: mae })).error).not.toBeNull()
    expect((await tx({ kind: 'expense', amount_cents: 1000, person_id: daCamila })).error).not.toBeNull()
  })
  it('editar o valor para menos que a parte é recusado', async () => {
    const r = await one<{ id: string }>(eduardo.from('transactions').insert({ kind: 'expense', scope: 'personal', date: '2026-12-11', account_id: acc, description: 'Mercado exemplo', amount_cents: 5000, person_id: mae, person_cents: 3000 }).select('id').single())
    expect((await eduardo.from('transactions').update({ amount_cents: 2000 }).eq('id', r.id)).error).not.toBeNull()
  })
  it('recebimento = settlement de entrada com pessoa, sem parte', async () => {
    expect((await tx({ kind: 'settlement', direction: 'in', amount_cents: 45280, person_id: mae, notes: 'Pix' })).error).toBeNull()
    expect((await tx({ kind: 'settlement', direction: 'in', amount_cents: 45280, person_id: mae, person_cents: 100 })).error).not.toBeNull()
  })
  it('apagar a pessoa mantém o lançamento, sem pessoa', async () => {
    const p = (await one<{ id: string }>(eduardo.from('people').insert({ name: 'Temporária exemplo' }).select('id').single())).id
    const t = (await one<{ id: string }>(eduardo.from('transactions').insert({ kind: 'expense', scope: 'personal', date: '2026-12-12', account_id: acc, description: 'Padaria exemplo', amount_cents: 700, person_id: p }).select('id').single())).id
    expect((await eduardo.from('people').delete().eq('id', p)).error).toBeNull()
    expect((await eduardo.from('transactions').select('person_id').eq('id', t).single()).data).toEqual({ person_id: null })
  })
})

describe('pessoa na regra', () => {
  const rule = (v: object) => eduardo.from('category_rules').insert({ household_id: hid, ...v }).select('person_id, kind').single()
  it('regra só de pessoa e regra de recebimento com pessoa são aceitas', async () => {
    expect((await rule({ pattern: 'PLANO CELULAR EXEMPLO', person_id: mae })).error).toBeNull()
    expect((await rule({ pattern: 'PIX RECEBIDO MAE EXEMPLO', kind: 'settlement', person_id: mae })).data).toEqual({ person_id: mae, kind: 'settlement' })
  })
  it('recusa regra de recebimento sem pessoa e pessoa de outro dono', async () => {
    expect((await rule({ pattern: 'PIX SEM PESSOA EXEMPLO', kind: 'settlement' })).error).not.toBeNull()
    expect((await rule({ pattern: 'OUTRO DONO EXEMPLO', person_id: daCamila })).error).not.toBeNull()
    expect((await rule({ pattern: 'TRANSF PESSOA EXEMPLO', kind: 'transfer', person_id: mae })).error).not.toBeNull()
  })
})

describe('regra com nome escolhido', () => {
  it('só o nome já basta; nome vazio ou longo demais é recusado', async () => {
    const ok = await eduardo.from('category_rules').insert({ pattern: 'rend pago aplic', rename_to: 'Banco Rendimentos' }).select('rename_to').single<{ rename_to: string }>()
    expect(ok.error).toBeNull()
    expect(ok.data?.rename_to).toBe('Banco Rendimentos')
    expect((await eduardo.from('category_rules').insert({ pattern: 'outro exemplo', rename_to: '  ' })).error).not.toBeNull()
    expect((await eduardo.from('category_rules').insert({ pattern: 'mais exemplo', rename_to: 'x'.repeat(61) })).error).not.toBeNull()
  })
})
