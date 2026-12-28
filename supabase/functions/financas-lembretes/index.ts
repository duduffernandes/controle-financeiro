// Função de lembretes (Supabase Edge Function, Deno). Publicada já empacotada: `npm run build:lembretes`.
// - action "public-key": devolve a chave pública VAPID (não é segredo) para o aparelho se inscrever.
// - action "test": manda "Lembretes ligados" só para os aparelhos de quem chamou (precisa estar logado).
// - action "send": chamada pelo agendamento diário (cabeçalho x-cron-secret); manda os lembretes do dia.
// As chaves ficam em financas_private.push_config, criadas aqui na primeira vez. A notificação nunca leva valores.
import postgres from 'npm:postgres@3.4.7'
import webpush from 'npm:web-push@3.6.7'
import { planPushes, type JobAccount, type JobBill, type JobCard } from '../../../src/push/reminderJob.ts'
import { todayInSaoPaulo } from '../../../src/lib/dates.ts'
import type { Tx } from '../../../src/domain/types.ts'

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Promise<Response>): void }

const SITE = 'https://duduffernandes.github.io'
const cors = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const db = postgres(Deno.env.get('SUPABASE_DB_URL') ?? '', { prepare: false, max: 1 })

async function config() {
  const [row] = await db<{ vapid_public: string | null; vapid_private: string | null; cron_secret: string }[]>`select vapid_public, vapid_private, cron_secret from financas_private.push_config`
  if (!row) throw new Error('config')
  if (row.vapid_public && row.vapid_private) return { pub: row.vapid_public, priv: row.vapid_private, cron: row.cron_secret }
  const k = webpush.generateVAPIDKeys()
  await db`update financas_private.push_config set vapid_public = ${k.publicKey}, vapid_private = ${k.privateKey} where vapid_public is null`
  return config()
}

async function userOf(req: Request): Promise<string | null> {
  const auth = req.headers.get('authorization') ?? ''
  const r = await fetch(`${Deno.env.get('SUPABASE_URL') ?? ''}/auth/v1/user`, { headers: { authorization: auth, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' } })
  if (!r.ok) return null
  const u = (await r.json()) as { id?: string }
  return u.id ?? null
}

interface Sub { id: string; owner_id: string; endpoint: string; p256dh: string; auth: string }

async function deliver(subs: Sub[], messageOf: (s: Sub) => { title: string; body: string } | null) {
  let sent = 0
  let removed = 0
  for (const s of subs) {
    const m = messageOf(s)
    if (!m) continue
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m), { TTL: 6 * 3600 })
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) { await db`delete from financas.push_subscriptions where id = ${s.id}`; removed++ }
    }
  }
  return { sent, removed }
}

async function sendDaily() {
  const today = todayInSaoPaulo()
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 200 * 86_400_000).toISOString().slice(0, 10)
  const [members, bills, payments, cards, txs, subs, accounts, plans, batches] = await Promise.all([
    db<{ user_id: string; household_id: string }[]>`select user_id, household_id from financas.household_members`,
    db<{ id: string; household_id: string; scope: 'personal' | 'household'; owner_id: string | null; description: string; first_due: string; recurrence: 'none' | 'monthly' | 'yearly'; end_date: string | null; amount_cents: string; card_id: string | null; payer_id: string | null }[]>`
      select id, household_id, scope, owner_id, description, first_due::text, recurrence, end_date::text, amount_cents::text, card_id, payer_id from financas.bills where not archived`,
    db<{ bill_id: string; due_date: string }[]>`select bill_id, due_date::text from financas.bill_payments where due_date >= ${today}::date - 3`,
    db<{ id: string; owner_id: string; nickname: string; closing_day: number; due_day: number; archived: boolean }[]>`select id, owner_id, nickname, closing_day, due_day, archived from financas.cards`,
    // Cartões (faturas) e conta corrente/dinheiro desde a referência (saldo). Descrição só das receitas (entradas previstas).
    db<{ id: string; owner_id: string; kind: Tx['kind']; date: string; amount_cents: string; account_id: string | null; card_id: string | null; transfer_account_id: string | null; direction: Tx['direction']; description: string; invoice_due: string | null; installment_number: number | null; installment_total: number | null }[]>`
      select t.id, t.owner_id, t.kind, t.date::text, t.amount_cents::text, t.account_id, t.card_id, t.transfer_account_id, t.direction,
        case when t.kind = 'income' then t.description else '' end as description, t.invoice_due::text, t.installment_number, t.installment_total
      from financas.transactions t
      where (t.card_id is not null and t.date >= ${since}::date)
         or exists (select 1 from financas.accounts a where a.id in (t.account_id, t.transfer_account_id)
                    and a.type in ('checking', 'cash') and not a.archived and t.date > a.reference_date)`,
    db<Sub[]>`select id, owner_id, endpoint, p256dh, auth from financas.push_subscriptions`,
    db<{ id: string; owner_id: string; type: string; archived: boolean; reference_balance_cents: string; reference_date: string }[]>`
      select id, owner_id, type, archived, reference_balance_cents::text, reference_date::text from financas.accounts where type in ('checking', 'cash')`,
    db<{ id: string; owner_id: string; description: string; amount_cents: string; varies: boolean; day: number }[]>`
      select id, owner_id, description, amount_cents::text, varies, day from financas.income_plans where not archived`,
    db<{ owner_id: string; card_id: string | null; account_id: string | null; created_at: string; period_end: string | null }[]>`
      select owner_id, card_id, account_id, to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at, period_end::text from financas.import_batches`,
  ])
  const plan = planPushes({
    today,
    members: members.map((m) => ({ userId: m.user_id, householdId: m.household_id })),
    bills: bills.map((b): JobBill => ({ id: b.id, householdId: b.household_id, scope: b.scope, ownerId: b.owner_id, description: b.description, firstDue: b.first_due,
      recurrence: b.recurrence, endDate: b.end_date, amountCents: Number(b.amount_cents), onCard: b.card_id !== null, archived: false, payerId: b.payer_id })),
    billPayments: payments.map((p) => ({ billId: p.bill_id, dueDate: p.due_date })),
    cards: cards.map((c): JobCard => ({ id: c.id, ownerId: c.owner_id, nickname: c.nickname, closingDay: c.closing_day, dueDay: c.due_day, archived: c.archived })),
    txs: txs.map((t): Tx => ({ id: t.id, ownerId: t.owner_id, kind: t.kind, scope: 'personal', date: t.date, amountCents: Number(t.amount_cents), accountId: t.account_id,
      cardId: t.card_id, transferAccountId: t.transfer_account_id, direction: t.direction, categoryId: null, description: t.description, installmentNumber: t.installment_number,
      installmentTotal: t.installment_total, outsideAverage: false, invoiceDue: t.invoice_due })),
    subscriptions: subs.map((s) => ({ id: s.id, ownerId: s.owner_id })),
    accounts: accounts.map((a): JobAccount => ({ id: a.id, ownerId: a.owner_id, type: a.type, archived: a.archived, referenceBalanceCents: Number(a.reference_balance_cents), referenceDate: a.reference_date })),
    incomePlans: plans.map((p) => ({ id: p.id, ownerId: p.owner_id, description: p.description, amountCents: Number(p.amount_cents), varies: p.varies, day: p.day, archived: false })),
    batches: batches.map((b) => ({ ownerId: b.owner_id, cardId: b.card_id, accountId: b.account_id, createdAt: b.created_at, periodEnd: b.period_end })),
  })
  const byId = new Map(plan.map((p) => [p.subscriptionId, p.message]))
  return deliver(subs, (s) => byId.get(s.id) ?? null)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json({ error: 'método' }, 405)
  try {
    const { action } = (await req.json().catch(() => ({}))) as { action?: string }
    const cfg = await config()
    webpush.setVapidDetails(`${SITE}/controle-financeiro/`, cfg.pub, cfg.priv)
    if (action === 'public-key') return json({ publicKey: cfg.pub })
    if (action === 'send') {
      if (req.headers.get('x-cron-secret') !== cfg.cron) return json({ error: 'proibido' }, 403)
      return json(await sendDaily())
    }
    if (action === 'test') {
      const uid = await userOf(req)
      if (!uid) return json({ error: 'entre de novo' }, 401)
      const subs = await db<Sub[]>`select id, owner_id, endpoint, p256dh, auth from financas.push_subscriptions where owner_id = ${uid}`
      return json(await deliver(subs, () => ({ title: 'Lembretes ligados', body: 'Você vai receber aqui os vencimentos de hoje e de amanhã, sem valores.' })))
    }
    return json({ error: 'ação' }, 400)
  } catch {
    return json({ error: 'falha' }, 500)
  }
})
