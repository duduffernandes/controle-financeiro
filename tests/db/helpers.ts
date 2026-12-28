/**
 * Ajudantes dos testes de privacidade. Rodam SOMENTE contra o Supabase local
 * (supabase start). As chaves abaixo são as chaves padrão e públicas do
 * ambiente local de desenvolvimento, nunca as do projeto real.
 */
import { execSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import postgres from 'postgres'

interface LocalStatus {
  API_URL: string
  DB_URL: string
  PUBLISHABLE_KEY: string
  SECRET_KEY: string
}

let cached: LocalStatus | null = null
export function local(): LocalStatus {
  if (cached) return cached
  const out = execSync('npx supabase status -o json', {
    encoding: 'utf8',
    env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const json = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)) as LocalStatus
  const host = new URL(json.API_URL).hostname
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('Os testes de privacidade só rodam contra o Supabase LOCAL.')
  }
  cached = json
  return json
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TestClient = SupabaseClient<any, any, any>

export const sql = () => postgres(local().DB_URL, { max: 1, onnotice: () => {} })

export function anonClient(): TestClient {
  return createClient(local().API_URL, local().PUBLISHABLE_KEY, {
    db: { schema: 'financas' },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

function adminClient(): TestClient {
  return createClient(local().API_URL, local().SECRET_KEY, {
    db: { schema: 'financas' },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export const PASSWORD = 'Teste-Local-123456'
export const USERS = {
  eduardo: 'eduardo.teste@example.com',
  camila: 'camila.teste@example.com',
  intruso: 'intruso.teste@example.com',
} as const
export type TestUser = keyof typeof USERS

/** Recria do zero: usuários fictícios, casa e permissões padrão. */
export async function resetFixtures(): Promise<Record<TestUser, string>> {
  const db = sql()
  try {
    await db`delete from financas.households`
    await db`delete from auth.users where email = any(${Object.values(USERS)})`
  } finally {
    await db.end()
  }
  const admin = adminClient()
  const ids = {} as Record<TestUser, string>
  for (const [name, email] of Object.entries(USERS) as [TestUser, string][]) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    })
    if (error || !data.user) throw error ?? new Error('createUser falhou')
    ids[name] = data.user.id
  }
  const db2 = sql()
  try {
    await db2`select financas_private.bootstrap_household(
      'Casa de Teste', ${USERS.eduardo}, 'Eduardo', ${USERS.camila}, 'Camila')`
  } finally {
    await db2.end()
  }
  return ids
}

export async function signIn(user: TestUser): Promise<SupabaseClient> {
  const client = anonClient()
  const { error } = await client.auth.signInWithPassword({ email: USERS[user], password: PASSWORD })
  if (error) throw error
  return client
}

// --- TOTP (RFC 6238) para simular o app autenticador ---------------------------
function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const ch of input.replace(/=+$/, '').toUpperCase()) {
    const v = alphabet.indexOf(ch)
    if (v < 0) continue
    bits += v.toString(2).padStart(5, '0')
  }
  const bytes: number[] = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}

export function totp(secret: string, now = Date.now()): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)))
  const h = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const offset = (h[h.length - 1] ?? 0) & 0xf
  const code = (h.readUInt32BE(offset) & 0x7fffffff) % 1_000_000
  return code.toString().padStart(6, '0')
}

/** Cadastra e verifica TOTP; devolve o segredo para gerar códigos depois. */
export async function enrollTotp(client: SupabaseClient): Promise<{ factorId: string; secret: string }> {
  const { data, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'teste' })
  if (error || !data) throw error ?? new Error('enroll falhou')
  const factorId = data.id
  const secret = data.totp.secret
  await verifyTotp(client, factorId, secret)
  return { factorId, secret }
}

export async function verifyTotp(client: SupabaseClient, factorId: string, secret: string) {
  const { data: ch, error: e1 } = await client.auth.mfa.challenge({ factorId })
  if (e1 || !ch) throw e1 ?? new Error('challenge falhou')
  const { error: e2 } = await client.auth.mfa.verify({ factorId, challengeId: ch.id, code: totp(secret) })
  if (e2) throw e2
}

/** Avalia funções de permissão como se fosse um usuário (via claims do JWT). */
export async function asUser<T>(userId: string | null, aal: 'aal1' | 'aal2', query: string): Promise<T> {
  const db = sql()
  try {
    return await db.begin(async (tx) => {
      const claims = userId
        ? JSON.stringify({ sub: userId, role: 'authenticated', aal })
        : JSON.stringify({ role: 'anon' })
      await tx`select set_config('request.jwt.claims', ${claims}, true)`
      await tx.unsafe(`set local role ${userId ? 'authenticated' : 'anon'}`)
      const rows = await tx.unsafe(query)
      return rows[0]?.result as T
    }) as T
  } finally {
    await db.end()
  }
}
