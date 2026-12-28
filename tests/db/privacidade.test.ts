/**
 * Testes de privacidade da Fase 1, direto pela API (PostgREST), com:
 *   eduardo (administrador), camila (membro), intruso (logado, fora da casa) e anônimo.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  anonClient, asUser, enrollTotp, resetFixtures, signIn, sql, verifyTotp, type TestUser,
} from './helpers'

const TABLES = ['households', 'household_members', 'profiles', 'access_grants'] as const

let ids: Record<TestUser, string>
let eduardo: SupabaseClient
let camila: SupabaseClient
let intruso: SupabaseClient
let anon: SupabaseClient

beforeAll(async () => {
  ids = await resetFixtures()
  ;[eduardo, camila, intruso] = await Promise.all([signIn('eduardo'), signIn('camila'), signIn('intruso')])
  anon = anonClient()
})

describe('estrutura', () => {
  it('toda tabela do esquema public tem RLS ativado', async () => {
    const db = sql()
    try {
      const rows = await db<{ tablename: string }[]>`
        select c.relname as tablename from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'financas' and c.relkind in ('r', 'p') and not c.relrowsecurity`
      expect(rows.map((r) => r.tablename)).toEqual([])
    } finally {
      await db.end()
    }
  })

  it('não existem views no esquema public (views podem furar o RLS)', async () => {
    const db = sql()
    try {
      const rows = await db`select table_name from information_schema.views where table_schema = 'financas'`
      expect(rows).toEqual([])
    } finally {
      await db.end()
    }
  })

  it('funções security definer do esquema public são só as previstas', async () => {
    const db = sql()
    try {
      const rows = await db<{ proname: string }[]>`
        select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'financas' and p.prosecdef order by 1`
      expect(rows.map((r) => r.proname)).toEqual(['set_access_grant'])
    } finally {
      await db.end()
    }
  })

  it('o esquema private não é acessível pela API', async () => {
    const { error } = await camila.schema('financas_private').rpc('my_household_id')
    expect(error).not.toBeNull()
  })
})

describe('anônimo', () => {
  it.each(TABLES)('não lê %s', async (table) => {
    const { data, error } = await anon.from(table).select('*')
    expect(error !== null || (data ?? []).length === 0).toBe(true)
  })

  it('não cria casa nem se adiciona', async () => {
    const { error: e1 } = await anon.from('households').insert({ name: 'invasão' })
    const { error: e2 } = await anon.from('household_members').insert({
      household_id: '00000000-0000-0000-0000-000000000000', user_id: ids.intruso, role: 'admin',
    })
    expect(e1).not.toBeNull()
    expect(e2).not.toBeNull()
  })

  it('não altera permissões', async () => {
    const { error } = await anon.rpc('set_access_grant', {
      p_owner: ids.eduardo, p_grantee: ids.camila, p_can_read: true, p_can_edit: true,
    })
    expect(error).not.toBeNull()
  })

  it('só consegue chamar o ping, que não revela nada', async () => {
    const { data, error } = await anon.rpc('ping')
    expect(error).toBeNull()
    expect(data).toBe(true)
  })
})

describe('intruso autenticado (fora da casa)', () => {
  it.each(TABLES)('não lê %s', async (table) => {
    const { data, error } = await intruso.from(table).select('*')
    expect(error).toBeNull()
    expect(data).toEqual([])
  })

  it('não se adiciona à casa', async () => {
    const db = sql()
    const [hh] = await db<{ id: string }[]>`select id from financas.households limit 1`
    await db.end()
    expect(hh).toBeDefined()
    const { error } = await intruso.from('household_members').insert({
      household_id: hh?.id, user_id: ids.intruso, role: 'admin',
    })
    expect(error).not.toBeNull()
  })

  it('não cria perfil nem casa', async () => {
    const { error: e1 } = await intruso.from('households').insert({ name: 'minha casa' })
    expect(e1).not.toBeNull()
  })

  it('não altera o nome de ninguém', async () => {
    const { data } = await intruso.from('profiles').update({ display_name: 'hack' }).eq('user_id', ids.camila).select()
    expect(data ?? []).toEqual([])
  })

  it('não altera permissões', async () => {
    const { error } = await intruso.rpc('set_access_grant', {
      p_owner: ids.camila, p_grantee: ids.intruso, p_can_read: true, p_can_edit: true,
    })
    expect(error).not.toBeNull()
  })
})

describe('camila (membro)', () => {
  it('vê a casa, os dois membros, os dois nomes e as permissões vigentes', async () => {
    const hh = await camila.from('households').select('*')
    const members = await camila.from('household_members').select('*')
    const profiles = await camila.from('profiles').select('display_name').order('display_name')
    const grants = await camila.from('access_grants').select('owner_id, grantee_id, can_read, can_edit')
    expect(hh.data).toHaveLength(1)
    expect(members.data).toHaveLength(2)
    expect(profiles.data?.map((p) => p.display_name)).toEqual(['Camila', 'Eduardo'])
    expect(grants.data).toEqual([
      { owner_id: ids.camila, grantee_id: ids.eduardo, can_read: true, can_edit: false },
    ])
  })

  it('edita só o próprio nome', async () => {
    const own = await camila.from('profiles').update({ display_name: 'Camila W.' }).eq('user_id', ids.camila).select()
    expect(own.data).toHaveLength(1)
    const other = await camila.from('profiles').update({ display_name: 'x' }).eq('user_id', ids.eduardo).select()
    expect(other.data ?? []).toEqual([])
    await camila.from('profiles').update({ display_name: 'Camila' }).eq('user_id', ids.camila)
  })

  it('não muda a própria casa pelo perfil', async () => {
    const { error } = await camila.from('profiles').update({ household_id: '00000000-0000-0000-0000-000000000000' }).eq('user_id', ids.camila)
    expect(error).not.toBeNull()
  })

  it('não vira administradora nem sai/remove alguém da casa', async () => {
    const up = await camila.from('household_members').update({ role: 'admin' }).eq('user_id', ids.camila)
    const del = await camila.from('household_members').delete().eq('user_id', ids.eduardo)
    expect(up.error).not.toBeNull()
    expect(del.error).not.toBeNull()
  })

  it('não altera permissões (não é administradora)', async () => {
    const { error } = await camila.rpc('set_access_grant', {
      p_owner: ids.eduardo, p_grantee: ids.camila, p_can_read: true, p_can_edit: true,
    })
    expect(error).not.toBeNull()
  })

  it('não escreve direto na tabela de permissões', async () => {
    const { error } = await camila.from('access_grants').update({ can_edit: true }).eq('owner_id', ids.camila)
    expect(error).not.toBeNull()
  })
})

describe('regras de acesso aos dados pessoais (usadas a partir da Fase 2)', () => {
  const canRead = (who: string | null, aal: 'aal1' | 'aal2', owner: string) =>
    asUser<boolean>(who, aal, `select financas_private.can_read_user_data('${owner}') as result`)
  const canEdit = (who: string | null, aal: 'aal1' | 'aal2', owner: string) =>
    asUser<boolean>(who, aal, `select financas_private.can_edit_user_data('${owner}') as result`)

  it('cada um lê e edita os próprios dados', async () => {
    expect(await canRead(ids.camila, 'aal1', ids.camila)).toBe(true)
    expect(await canEdit(ids.camila, 'aal1', ids.camila)).toBe(true)
  })

  it('eduardo lê os dados da camila SÓ com verificação em duas etapas (aal2)', async () => {
    expect(await canRead(ids.eduardo, 'aal1', ids.camila)).toBe(false)
    expect(await canRead(ids.eduardo, 'aal2', ids.camila)).toBe(true)
  })

  it('eduardo não edita os dados da camila (padrão: só ver)', async () => {
    expect(await canEdit(ids.eduardo, 'aal2', ids.camila)).toBe(false)
  })

  it('camila não lê nem edita os dados do eduardo (padrão)', async () => {
    expect(await canRead(ids.camila, 'aal2', ids.eduardo)).toBe(false)
    expect(await canEdit(ids.camila, 'aal2', ids.eduardo)).toBe(false)
  })

  it('intruso e anônimo não leem ninguém', async () => {
    expect(await canRead(ids.intruso, 'aal2', ids.camila)).toBe(false)
    expect(await canRead(ids.intruso, 'aal2', ids.eduardo)).toBe(false)
    // O anônimo nem chega a executar: não tem acesso ao esquema interno.
    await expect(canRead(null, 'aal2', ids.camila)).rejects.toThrow(/permission denied/)
  })
})

describe('eduardo (administrador) e a verificação em duas etapas', () => {
  it('sem segundo fator, não consegue alterar permissões', async () => {
    const { error } = await eduardo.rpc('set_access_grant', {
      p_owner: ids.eduardo, p_grantee: ids.camila, p_can_read: true, p_can_edit: false,
    })
    expect(error).not.toBeNull()
  })

  it('com segundo fator (aal2), altera permissões e a camila passa a ver os dados dele', async () => {
    const { factorId, secret } = await enrollTotp(eduardo)
    const { error } = await eduardo.rpc('set_access_grant', {
      p_owner: ids.eduardo, p_grantee: ids.camila, p_can_read: true, p_can_edit: false,
    })
    expect(error).toBeNull()

    const { data: grants } = await camila.from('access_grants').select('owner_id, can_read, can_edit')
      .eq('owner_id', ids.eduardo)
    expect(grants).toEqual([{ owner_id: ids.eduardo, can_read: true, can_edit: false }])
    expect(await asUser<boolean>(ids.camila, 'aal1', `select financas_private.can_read_user_data('${ids.eduardo}') as result`)).toBe(false)
    expect(await asUser<boolean>(ids.camila, 'aal2', `select financas_private.can_read_user_data('${ids.eduardo}') as result`)).toBe(true)

    // Não deixa incluir o intruso.
    const bad = await eduardo.rpc('set_access_grant', {
      p_owner: ids.camila, p_grantee: ids.intruso, p_can_read: true, p_can_edit: false,
    })
    expect(bad.error).not.toBeNull()

    // Editar implica ver.
    await eduardo.rpc('set_access_grant', {
      p_owner: ids.camila, p_grantee: ids.eduardo, p_can_read: false, p_can_edit: true,
    })
    const { data: g2 } = await eduardo.from('access_grants').select('can_read, can_edit').eq('owner_id', ids.camila)
    expect(g2).toEqual([{ can_read: true, can_edit: true }])

    // Volta ao padrão combinado.
    await eduardo.rpc('set_access_grant', {
      p_owner: ids.camila, p_grantee: ids.eduardo, p_can_read: true, p_can_edit: false,
    })
    await eduardo.rpc('set_access_grant', {
      p_owner: ids.eduardo, p_grantee: ids.camila, p_can_read: false, p_can_edit: false,
    })

    // Uma nova sessão só com senha (aal1) não vê NADA enquanto não confirmar o código.
    const semCodigo = await signIn('eduardo')
    for (const table of TABLES) {
      const { data } = await semCodigo.from(table).select('*')
      expect(data, table).toEqual([])
    }
    await verifyTotp(semCodigo, factorId, secret)
    const { data: depois } = await semCodigo.from('profiles').select('*')
    expect(depois).toHaveLength(2)
  })
})
