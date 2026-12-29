/** Fase 8 — categorias em grupos e subcategorias; preferências do Início. */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { anonClient, resetFixtures, signIn, sql, type TestUser } from './helpers'
import { deleteMyData } from '../../src/backup/io'

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient

const need = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('faltou'); return v }

type Cat = { id: string; name: string; kind: string; parent_id: string | null; icon: string; color: string; archived: boolean; household_id: string }

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
})

async function cats(c: SupabaseClient): Promise<Cat[]> {
  const { data, error } = await c.from('categories').select('*')
  expect(error).toBeNull()
  return (data ?? []) as Cat[]
}

describe('categorias em dois níveis', () => {
  it('categorias padrão em dois níveis', async () => {
    const all = await cats(eduardo)
    const alim = all.find((c) => c.name === 'Alimentação' && c.parent_id === null)
    expect(alim?.icon).toBe('utensils')
    expect(alim?.color).toBe('orange')
    const kids = all.filter((c) => c.parent_id === alim?.id).map((c) => c.name).sort()
    expect(kids).toEqual(['Delivery', 'Mercado', 'Padaria e lanches', 'Restaurantes'])
    const income = all.filter((c) => c.kind === 'income')
    expect(income.map((c) => c.name).sort()).toEqual(['Outras receitas', 'Presentes recebidos', 'Renda extra', 'Rendimentos', 'Salário'])
    expect(income.every((c) => c.parent_id === null)).toBe(true)
    // Investimento é gasto (acompanhado em outro app)
    const inv = all.find((c) => c.name === 'Investimentos' && c.parent_id === null)
    expect([inv?.kind, inv?.icon, inv?.color]).toEqual(['expense', 'trendingUp', 'green'])
  })

  it('migração preserva ids', async () => {
    const db = sql()
    try {
      const [h] = await db<{ id: string }[]>`insert into financas.households (name) values ('Casa Antiga') returning id`
      const hid = need(h).id
      // Categorias como eram antes desta fase
      const old = await db<{ id: string; name: string }[]>`
        insert into financas.categories (household_id, name, kind, sort_order, archived)
        select ${hid}, n, k, o, a from (values
          ('Moradia','expense',10,false), ('Mercado','expense',20,false), ('Restaurantes e delivery','expense',30,false),
          ('Lazer','expense',70,false), ('Pets','expense',90,true), ('Tarifas e juros','expense',110,false),
          ('Viagem de férias','expense',120,false), ('Salário','income',10,false)) as v(n,k,o,a)
        returning id, name`
      const idOf = (n: string) => need(old.find((r) => r.name === n)).id
      await db`select financas_private.migrate_categories_v2(${hid})`
      const after = await db<Cat[]>`select * from financas.categories where household_id = ${hid}`
      const by = (id: string) => need(after.find((c) => c.id === id))
      const nameOf = (id: string | null) => after.find((c) => c.id === id)?.name ?? null

      expect(by(idOf('Restaurantes e delivery')).name).toBe('Restaurantes')
      expect(nameOf(by(idOf('Restaurantes e delivery')).parent_id)).toBe('Alimentação')
      expect(nameOf(by(idOf('Mercado')).parent_id)).toBe('Alimentação')
      expect(by(idOf('Lazer')).name).toBe('Lazer e viagens')
      expect(by(idOf('Lazer')).parent_id).toBeNull()
      expect(by(idOf('Tarifas e juros')).name).toBe('Tarifas bancárias')
      expect(nameOf(by(idOf('Tarifas e juros')).parent_id)).toBe('Financeiro')
      expect(by(idOf('Moradia')).icon).toBe('house')
      expect(by(idOf('Viagem de férias')).parent_id).toBeNull()
      expect(by(idOf('Viagem de férias')).icon).toBe('dots')
      expect(by(idOf('Pets')).archived).toBe(true)
      expect(by(idOf('Salário')).parent_id).toBeNull()

      // Rodar de novo não muda nada
      const snapshot = JSON.stringify(after.map((c) => [c.id, c.name, c.parent_id, c.icon, c.color, c.archived]).sort())
      await db`select financas_private.migrate_categories_v2(${hid})`
      const again = await db<Cat[]>`select * from financas.categories where household_id = ${hid}`
      expect(JSON.stringify(again.map((c) => [c.id, c.name, c.parent_id, c.icon, c.color, c.archived]).sort())).toBe(snapshot)
      await db`delete from financas.households where id = ${hid}`
    } finally {
      await db.end()
    }
  })

  it('pai inválido é recusado', async () => {
    const all = await cats(eduardo)
    const hid = need(all[0]).household_id
    const moradia = need(all.find((c) => c.name === 'Moradia'))
    const energia = need(all.find((c) => c.name === 'Energia'))
    const salario = need(all.find((c) => c.name === 'Salário'))
    // Neto: pai que já tem pai
    expect((await eduardo.from('categories').insert({ household_id: hid, name: 'Neto', kind: 'expense', parent_id: energia.id })).error).not.toBeNull()
    // Pai de outro tipo
    expect((await eduardo.from('categories').insert({ household_id: hid, name: 'Bônus', kind: 'expense', parent_id: salario.id })).error).not.toBeNull()
    // Grupo com filhas não pode virar subcategoria
    expect((await eduardo.from('categories').update({ parent_id: need(all.find((c) => c.name === 'Transporte')).id }).eq('id', moradia.id).select()).error).not.toBeNull()
    // Pai de outra casa
    const db = sql()
    try {
      const [h] = await db<{ id: string }[]>`insert into financas.households (name) values ('Outra') returning id`
      const [p] = await db<{ id: string }[]>`insert into financas.categories (household_id, name) values (${need(h).id}, 'Grupo de fora') returning id`
      expect((await eduardo.from('categories').insert({ household_id: hid, name: 'Filha', kind: 'expense', parent_id: need(p).id })).error).not.toBeNull()
      await db`delete from financas.households where id = ${need(h).id}`
    } finally {
      await db.end()
    }
    // Intruso não cria nada na casa
    expect((await intruso.from('categories').insert({ household_id: hid, name: 'X', kind: 'expense' })).error).not.toBeNull()
  })

  it('mesmo nome em pais diferentes pode', async () => {
    const all = await cats(eduardo)
    const hid = need(all[0]).household_id
    const transporte = need(all.find((c) => c.name === 'Transporte' && c.parent_id === null))
    // "Manutenção" já existe em Moradia; em Transporte também pode
    expect(all.some((c) => c.name === 'Manutenção')).toBe(true)
    expect((await eduardo.from('categories').insert({ household_id: hid, name: 'Manutenção', kind: 'expense', parent_id: transporte.id })).error).toBeNull()
    expect((await eduardo.from('categories').insert({ household_id: hid, name: 'manutenção', kind: 'expense', parent_id: transporte.id })).error).not.toBeNull()
  })

  it('ícone e cor fora da lista', async () => {
    const hid = need((await cats(eduardo))[0]).household_id
    expect((await eduardo.from('categories').insert({ household_id: hid, name: 'Ícone ruim', kind: 'expense', icon: 'javascript' })).error).not.toBeNull()
    expect((await eduardo.from('categories').insert({ household_id: hid, name: 'Cor ruim', kind: 'expense', color: '#ff0000' })).error).not.toBeNull()
  })
})

describe('preferências do Início (por login)', () => {
  it('cada um grava e lê só a própria escolha', async () => {
    const r = await eduardo.from('user_preferences').upsert({ home_hidden: ['rosca'] }, { onConflict: 'owner_id' }).select('owner_id, home_hidden').single<{ owner_id: string; home_hidden: string[] }>()
    expect(r.error).toBeNull()
    expect(r.data).toEqual({ owner_id: ids.eduardo, home_hidden: ['rosca'] })
    // Camila não vê a linha do Eduardo (mesmo com a permissão de ver os dados dela)
    expect((await camila.from('user_preferences').select('*')).data).toEqual([])
    // Tentar gravar no nome do Eduardo grava para ela mesma
    const c = await camila.from('user_preferences').insert({ owner_id: ids.eduardo, home_hidden: ['saldo'] }).select('owner_id').single<{ owner_id: string }>()
    expect(c.data?.owner_id).toBe(ids.camila)
    expect((await eduardo.from('user_preferences').select('home_hidden').single<{ home_hidden: string[] }>()).data?.home_hidden).toEqual(['rosca'])
    // Nem trocar o dono depois
    expect((await camila.from('user_preferences').update({ owner_id: ids.eduardo }).eq('owner_id', ids.camila).select()).error).not.toBeNull()
  })
  it('anônimo e quem não é da casa não gravam', async () => {
    expect((await anonClient().from('user_preferences').insert({ home_hidden: [] })).error).not.toBeNull()
    expect((await intruso.from('user_preferences').insert({ home_hidden: [] })).error).not.toBeNull()
  })
  it('lista tem limite de tamanho', async () => {
    const many = Array.from({ length: 31 }, (_, i) => `k${i}`)
    expect((await eduardo.from('user_preferences').update({ home_hidden: many }).eq('owner_id', ids.eduardo).select()).error).not.toBeNull()
  })
})

describe('excluir meus dados', () => {
  it('apaga também a escolha do Início', async () => {
    await camila.from('user_preferences').upsert({ home_hidden: ['saldo'] }, { onConflict: 'owner_id' })
    await deleteMyData(camila, ids.camila)
    expect((await camila.from('user_preferences').select('owner_id')).data).toEqual([])
  })
})
