/**
 * Fase 2 — privacidade de contas, cartões, lançamentos e gastos da casa.
 * Pronto quando: um gasto da casa aparece para o outro SÓ com os campos permitidos.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { anonClient, enrollTotp, resetFixtures, signIn, type TestUser } from './helpers'

const PERSONAL = ['accounts', 'cards', 'transactions'] as const
const ALLOWED_HOUSEHOLD_FIELDS = [
  'amount_cents', 'category_id', 'created_at', 'date', 'description', 'household_id',
  'installment_number', 'installment_total', 'outside_average', 'paid_by', 'transaction_id', 'updated_at',
].sort()

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient
let anon: SupabaseClient
let eduAccount: string
let eduCard: string
let camAccount: string
let mercado: string
let lazer: string

function must<T>(v: T | undefined, what: string): T {
  if (v === undefined) throw new Error(`faltou ${what}`)
  return v
}

async function one<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await p
  if (error) throw error
  if (data === null || data === undefined) throw new Error('sem dados')
  return data
}

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
  anon = anonClient()
  const cats = await one(camila.from('categories').select('id, name'))
  mercado = must(cats.find((c) => c.name === 'Mercado'), 'Mercado').id
  lazer = must(cats.find((c) => c.name === 'Lazer e viagens'), 'Lazer e viagens').id
  eduAccount = (await one(eduardo.from('accounts').insert({
    institution: 'Banco Fictício', nickname: 'Corrente Edu', type: 'checking',
    reference_balance_cents: 500000, reference_date: '2026-03-01',
  }).select('id').single<{ id: string }>())).id
  eduCard = (await one(eduardo.from('cards').insert({
    institution: 'Cartão Fictício', nickname: 'Roxinho', last4: '1234', closing_day: 3, due_day: 10,
    payment_account_id: eduAccount,
  }).select('id').single<{ id: string }>())).id
  camAccount = (await one(camila.from('accounts').insert({
    institution: 'Banco Fictício', nickname: 'Conta Camila', type: 'checking',
    reference_balance_cents: 300000, reference_date: '2026-03-01',
  }).select('id').single<{ id: string }>())).id
})

describe('categorias padrão e compartilhadas', () => {
  it('a casa já vem com as categorias brasileiras', async () => {
    const names = (await one(eduardo.from('categories').select('name').eq('kind', 'expense'))).map((c) => c.name)
    expect(names).toEqual(expect.arrayContaining([
      'Moradia', 'Alimentação', 'Mercado', 'Restaurantes', 'Transporte', 'Saúde', 'Educação', 'Lazer e viagens',
      'Assinaturas', 'Pets', 'Financeiro', 'Tarifas bancárias', 'Impostos', 'Doações', 'Outros',
    ]))
  })
  it('categoria criada por um aparece para o outro; intruso não vê nem cria', async () => {
    const hh = must((await one(camila.from('households').select('id')))[0], 'casa').id
    await one(camila.from('categories').insert({ household_id: hh, name: 'Academia' }).select())
    const seen = await one(eduardo.from('categories').select('name').eq('name', 'Academia'))
    expect(seen).toHaveLength(1)
    expect(await one(intruso.from('categories').select('*'))).toEqual([])
    const { error } = await intruso.from('categories').insert({ household_id: hh, name: 'hack' })
    expect(error).not.toBeNull()
  })
})

describe('dados pessoais', () => {
  it('cada um vê só as próprias contas (Eduardo sem duas etapas não vê as da Camila)', async () => {
    const e = await one(eduardo.from('accounts').select('nickname'))
    const c = await one(camila.from('accounts').select('nickname'))
    expect(e.map((x) => x.nickname)).toEqual(['Corrente Edu'])
    expect(c.map((x) => x.nickname)).toEqual(['Conta Camila'])
    expect(await one(camila.from('cards').select('*'))).toEqual([])
  })

  it('intruso e anônimo não leem nada pessoal', async () => {
    for (const t of PERSONAL) {
      expect(await one(intruso.from(t).select('*')), t).toEqual([])
      const { data, error } = await anon.from(t).select('*')
      expect(error !== null || (data ?? []).length === 0, t).toBe(true)
    }
  })

  it('ninguém cria lançamento na conta ou cartão de outra pessoa', async () => {
    const a = await camila.from('transactions').insert({
      kind: 'expense', date: '2026-03-05', amount_cents: 100, description: 'x', account_id: eduAccount,
    })
    const b = await camila.from('transactions').insert({
      kind: 'expense', date: '2026-03-05', amount_cents: 100, description: 'x', card_id: eduCard,
    })
    const c = await camila.from('transactions').insert({
      owner_id: ids.eduardo, kind: 'expense', date: '2026-03-05', amount_cents: 100, description: 'x', account_id: eduAccount,
    })
    const d = await intruso.from('accounts').insert({ institution: 'x', nickname: 'x', type: 'checking' })
    expect(a.error).not.toBeNull()
    expect(b.error).not.toBeNull()
    expect(c.error).not.toBeNull()
    expect(d.error).not.toBeNull()
  })

  it('não dá para transferir um registro para outro dono', async () => {
    const { error } = await eduardo.from('accounts').update({ owner_id: ids.camila }).eq('id', eduAccount)
    expect(error).not.toBeNull()
  })

  it('regras do banco recusam valores inválidos', async () => {
    const neg = await eduardo.from('transactions').insert({
      kind: 'expense', date: '2026-03-05', amount_cents: -100, description: 'x', account_id: eduAccount,
    })
    const transferCasa = await eduardo.from('transactions').insert({
      kind: 'income', scope: 'household', date: '2026-03-05', amount_cents: 100, description: 'x', account_id: eduAccount,
    })
    const cartaoCompleto = await eduardo.from('cards').insert({
      institution: 'x', nickname: 'x', last4: '1234567812345678', closing_day: 1, due_day: 5,
    })
    expect(neg.error).not.toBeNull()
    expect(transferCasa.error).not.toBeNull()
    expect(cartaoCompleto.error).not.toBeNull()
  })
})

describe('gasto da casa (critério de pronto da Fase 2)', () => {
  let txId: string

  it('Eduardo lança no cartão como Casa; Camila vê SÓ os campos permitidos', async () => {
    txId = (await one(eduardo.from('transactions').insert({
      kind: 'expense', scope: 'household', date: '2026-03-08', amount_cents: 45678,
      description: 'Supermercado', original_description: 'SUPERMERC XPTO*LJ 0042 SAO PAULO',
      card_id: eduCard, category_id: mercado, installment_number: 1, installment_total: 1,
    }).select('id').single<{ id: string }>())).id

    const rows = await one(camila.from('household_expenses').select('*'))
    expect(rows).toHaveLength(1)
    const row = must(rows[0], 'gasto')
    expect(Object.keys(row).sort()).toEqual(ALLOWED_HOUSEHOLD_FIELDS)
    expect(row).toMatchObject({
      date: '2026-03-08', description: 'Supermercado', amount_cents: 45678, category_id: mercado,
      paid_by: ids.eduardo, installment_number: 1, installment_total: 1,
    })
    expect(JSON.stringify(row)).not.toMatch(/XPTO|Roxinho|1234|Cartão Fictício|Banco Fictício/)

    // E a Camila continua sem acesso ao lançamento original, ao cartão e à conta.
    expect(await one(camila.from('transactions').select('*').eq('id', txId))).toEqual([])
    expect(await one(camila.from('cards').select('*'))).toEqual([])
  })

  it('editar o lançamento atualiza o gasto da casa', async () => {
    await one(eduardo.from('transactions').update({ amount_cents: 40000, description: 'Mercado do mês' }).eq('id', txId).select())
    const row = (await one(camila.from('household_expenses').select('amount_cents, description')))[0]
    expect(row).toEqual({ amount_cents: 40000, description: 'Mercado do mês' })
  })

  it('Camila não edita nem apaga o gasto do Eduardo', async () => {
    const up = await camila.from('household_expenses').update({ amount_cents: 1 }).eq('transaction_id', txId)
    const del = await camila.from('household_expenses').delete().eq('transaction_id', txId)
    const upTx = await camila.from('transactions').update({ amount_cents: 1 }).eq('id', txId).select()
    expect(up.error).not.toBeNull()
    expect(del.error).not.toBeNull()
    expect(upTx.data ?? []).toEqual([])
    const row = (await one(eduardo.from('household_expenses').select('amount_cents')))[0]
    expect(row?.amount_cents).toBe(40000)
  })

  it('Camila comenta e contesta; intruso não', async () => {
    await one(camila.from('expense_comments').insert({ transaction_id: txId, kind: 'dispute', body: 'Esse valor está certo?' }).select())
    const seen = await one(eduardo.from('expense_comments').select('author_id, kind, body'))
    expect(seen).toEqual([{ author_id: ids.camila, kind: 'dispute', body: 'Esse valor está certo?' }])
    const bad = await intruso.from('expense_comments').insert({ transaction_id: txId, body: 'oi' })
    expect(bad.error).not.toBeNull()
    // Não dá para se passar pelo outro autor.
    await one(camila.from('expense_comments').insert({ transaction_id: txId, body: 'ok', author_id: ids.eduardo }).select())
    const authors = (await one(eduardo.from('expense_comments').select('author_id'))).map((r) => r.author_id)
    expect(authors.every((a) => a === ids.camila)).toBe(true)
  })

  it('estorno da casa aparece negativo, reduzindo a categoria', async () => {
    await one(eduardo.from('transactions').insert({
      kind: 'refund', scope: 'household', date: '2026-03-09', amount_cents: 5000,
      description: 'Estorno mercado', card_id: eduCard, category_id: mercado,
    }).select())
    const amounts = (await one(camila.from('household_expenses').select('amount_cents').order('date'))).map((r) => r.amount_cents)
    expect(amounts).toEqual([40000, -5000])
  })

  it('desmarcar Casa tira o gasto da visão da Camila; excluir também', async () => {
    await one(eduardo.from('transactions').update({ scope: 'personal' }).eq('id', txId).select())
    expect(await one(camila.from('household_expenses').select('transaction_id').eq('transaction_id', txId))).toEqual([])
    await one(eduardo.from('transactions').update({ scope: 'household' }).eq('id', txId).select())
    expect(await one(camila.from('household_expenses').select('transaction_id').eq('transaction_id', txId))).toHaveLength(1)
    await one(eduardo.from('transactions').delete().eq('id', txId).select())
    expect(await one(camila.from('household_expenses').select('transaction_id').eq('transaction_id', txId))).toEqual([])
  })

  it('gasto pessoal nunca aparece para o outro', async () => {
    await one(camila.from('transactions').insert({
      kind: 'expense', date: '2026-03-10', amount_cents: 9900, description: 'Presente surpresa',
      account_id: camAccount, category_id: lazer,
    }).select())
    const visto = await one(eduardo.from('household_expenses').select('description'))
    expect(visto.map((r) => r.description)).not.toContain('Presente surpresa')
  })

  it('intruso e anônimo não veem gastos da casa nem comentários', async () => {
    expect(await one(intruso.from('household_expenses').select('*'))).toEqual([])
    expect(await one(intruso.from('expense_comments').select('*'))).toEqual([])
    const { data } = await anon.from('household_expenses').select('*')
    expect(data ?? []).toEqual([])
  })
})

describe('permissão do administrador (exige duas etapas)', () => {
  it('Eduardo com aal2 VÊ os dados pessoais da Camila, mas não edita', async () => {
    await enrollTotp(eduardo)
    const contas = (await one(eduardo.from('accounts').select('nickname').order('nickname'))).map((a) => a.nickname)
    expect(contas).toEqual(['Conta Camila', 'Corrente Edu'])
    const tx = await one(eduardo.from('transactions').select('description').eq('owner_id', ids.camila))
    expect(tx.map((t) => t.description)).toContain('Presente surpresa')

    const up = await eduardo.from('accounts').update({ nickname: 'hack' }).eq('id', camAccount).select()
    expect(up.data ?? []).toEqual([])
    const ins = await eduardo.from('transactions').insert({
      owner_id: ids.camila, kind: 'expense', date: '2026-03-11', amount_cents: 100, description: 'x', account_id: camAccount,
    })
    expect(ins.error).not.toBeNull()
  })

  it('Camila continua sem ver os dados pessoais do Eduardo', async () => {
    expect((await one(camila.from('accounts').select('nickname'))).map((a) => a.nickname)).toEqual(['Conta Camila'])
    expect(await one(camila.from('transactions').select('*').eq('owner_id', ids.eduardo))).toEqual([])
  })

  it('ligando "editar", Eduardo passa a editar os dados da Camila', async () => {
    const { error } = await eduardo.rpc('set_access_grant', { p_owner: ids.camila, p_grantee: ids.eduardo, p_can_read: true, p_can_edit: true })
    expect(error).toBeNull()
    const up = await one(eduardo.from('accounts').update({ nickname: 'Conta da Camila' }).eq('id', camAccount).select())
    expect(up).toHaveLength(1)
    await eduardo.rpc('set_access_grant', { p_owner: ids.camila, p_grantee: ids.eduardo, p_can_read: true, p_can_edit: false })
  })

  it('ligando "Camila vê os meus", ela passa a ver; desligando, deixa de ver', async () => {
    await eduardo.rpc('set_access_grant', { p_owner: ids.eduardo, p_grantee: ids.camila, p_can_read: true, p_can_edit: false })
    // A Camila só lê dados de outra pessoa com aal2.
    expect(await one(camila.from('accounts').select('nickname').eq('owner_id', ids.eduardo))).toEqual([])
    await enrollTotp(camila)
    expect((await one(camila.from('accounts').select('nickname').eq('owner_id', ids.eduardo))).map((a) => a.nickname))
      .toEqual(['Corrente Edu'])
    await eduardo.rpc('set_access_grant', { p_owner: ids.eduardo, p_grantee: ids.camila, p_can_read: false, p_can_edit: false })
    expect(await one(camila.from('accounts').select('nickname').eq('owner_id', ids.eduardo))).toEqual([])
  })
})
