/**
 * Cópia dos dados (Fase 7). Tudo acontece no navegador: o arquivo é gerado e baixado no aparelho,
 * nunca enviado a lugar nenhum. A restauração só ACRESCENTA o que falta (não apaga nem sobrescreve).
 */
import { z } from 'zod'
import { formatDateBR } from '../lib/dates'

export const BACKUP_APP = 'controle-financeiro-fw'
export const BACKUP_VERSION = 1

type Row = Record<string, unknown>

/** Colunas gravadas por tabela, na ordem em que a restauração precisa inserir. */
export const TABLES = {
  categories: ['id', 'name', 'kind', 'sort_order', 'archived', 'parent_id', 'icon', 'color'],
  accounts: ['id', 'owner_id', 'institution', 'nickname', 'type', 'reference_balance_cents', 'reference_date', 'archived', 'overdraft_limit_cents'],
  cards: ['id', 'owner_id', 'institution', 'nickname', 'last4', 'closing_day', 'due_day', 'payment_account_id', 'archived', 'credit_limit_cents'],
  income_plans: ['id', 'owner_id', 'description', 'amount_cents', 'varies', 'day', 'account_id', 'archived'],
  people: ['id', 'owner_id', 'name', 'color', 'archived'],
  import_batches: ['id', 'owner_id', 'account_id', 'card_id', 'format', 'bank', 'period_start', 'period_end', 'row_count',
    'file_name', 'new_count', 'existing_count', 'changed_count', 'doubt_count', 'pending_count'],
  transactions: ['id', 'owner_id', 'kind', 'scope', 'date', 'amount_cents', 'account_id', 'card_id', 'transfer_account_id', 'direction',
    'category_id', 'description', 'original_description', 'notes', 'installment_group_id', 'installment_number', 'installment_total',
    'outside_average', 'import_batch_id', 'external_id', 'fingerprint', 'needs_review', 'invoice_due', 'person_id', 'person_cents'],
  expense_comments: ['id', 'transaction_id', 'author_id', 'kind', 'body', 'created_at'],
  category_rules: ['id', 'owner_id', 'pattern', 'category_id', 'scope', 'kind', 'person_id', 'rename_to', 'use_count', 'last_used_at'],
  import_templates: ['id', 'owner_id', 'name', 'config'],
  household_settlements: ['id', 'from_id', 'to_id', 'amount_cents', 'date', 'note', 'created_by'],
  budgets: ['id', 'scope', 'owner_id', 'category_id', 'limit_cents'],
  bills: ['id', 'scope', 'owner_id', 'description', 'amount_cents', 'estimated', 'first_due', 'recurrence', 'end_date', 'category_id', 'card_id', 'payer_id', 'archived'],
  bill_payments: ['id', 'bill_id', 'due_date', 'paid_on', 'amount_cents', 'created_by'],
  goals: ['id', 'scope', 'owner_id', 'name', 'target_cents', 'target_date', 'archived'],
  goal_contributions: ['id', 'goal_id', 'date', 'amount_cents', 'note', 'created_by'],
  suggestion_actions: ['id', 'view', 'key', 'status', 'snoozed_until', 'title', 'baseline_cents', 'estimate_cents', 'target', 'started_on'],
} as const satisfies Record<string, readonly string[]>

export type TableName = keyof typeof TABLES
export const TABLE_ORDER = Object.keys(TABLES) as TableName[]
export type BackupData = Record<TableName, Row[]>

export const TABLE_LABEL: Record<TableName, string> = {
  categories: 'categorias', accounts: 'contas', cards: 'cartões', income_plans: 'entradas previstas', people: 'pessoas (A receber)', import_batches: 'importações', transactions: 'lançamentos',
  expense_comments: 'comentários', category_rules: 'regras de categoria', import_templates: 'modelos de CSV',
  household_settlements: 'Pix de acerto', budgets: 'orçamentos', bills: 'contas a pagar', bill_payments: 'pagamentos de contas',
  goals: 'metas', goal_contributions: 'aportes', suggestion_actions: 'decisões sobre sugestões',
}

export interface Backup {
  app: typeof BACKUP_APP
  version: typeof BACKUP_VERSION
  exportedAt: string
  ownerId: string
  data: BackupData
}

/** Mantém só as colunas conhecidas (o arquivo nunca leva casa, datas internas etc.). */
export function pick(table: TableName, row: Row): Row {
  const out: Row = {}
  for (const c of TABLES[table]) if (c in row) out[c] = row[c]
  return out
}

export function buildBackup(ownerId: string, data: Partial<BackupData>, now: Date): Backup {
  const full = Object.fromEntries(TABLE_ORDER.map((t) => [t, (data[t] ?? []).map((r) => pick(t, r))])) as BackupData
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), ownerId, data: full }
}

const rowSchema = z.record(z.string(), z.unknown())
const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.string(),
  ownerId: z.uuid(),
  data: z.object(Object.fromEntries(TABLE_ORDER.map((t) => [t, z.array(rowSchema).max(200_000).default([])])) as Record<TableName, z.ZodDefault<z.ZodArray<typeof rowSchema>>>),
})

/** Lê e valida o arquivo. Mensagens em português simples. */
export function parseBackup(text: string): { ok: true; backup: Backup } | { ok: false; error: string } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'O arquivo não é um JSON válido.' }
  }
  const r = backupSchema.safeParse(raw)
  if (!r.success) {
    const app = (raw as { app?: unknown } | null)?.app
    return { ok: false, error: app === BACKUP_APP ? 'O arquivo está incompleto ou foi alterado.' : 'Este arquivo não é uma cópia deste app.' }
  }
  const data = Object.fromEntries(TABLE_ORDER.map((t) => [t, r.data.data[t].map((row) => pick(t, row))])) as BackupData
  return { ok: true, backup: { ...r.data, data } }
}

export interface RestorePlan {
  /** Categorias que não existem nesta casa e serão criadas */
  newCategories: Row[]
  /** Linhas a inserir, por tabela, já com categorias trocadas para as desta casa */
  insert: BackupData
  /** Quantas linhas foram puladas por já existirem ou não serem suas */
  skipped: number
  /** Linhas de outra pessoa no arquivo (nunca restauradas) */
  notYours: number
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')

/**
 * Decide o que entra na restauração. Regras:
 * - só linhas SUAS (ou da Casa) entram; nada é sobrescrito nem apagado;
 * - categoria do arquivo vira a categoria de mesmo nome e tipo desta casa (ou é criada);
 * - evita os limites de "único" do banco (mesma importação, mesmo orçamento, mesmo pagamento).
 */
export function planRestore(backup: Backup, current: BackupData, me: string): RestorePlan {
  const insert = Object.fromEntries(TABLE_ORDER.map((t) => [t, [] as Row[]])) as BackupData
  let skipped = 0
  let notYours = 0
  // Cópia de outra pessoa: nada entra (cada um restaura a própria)
  if (backup.ownerId !== me) {
    return { newCategories: [], insert, skipped: 0, notYours: TABLE_ORDER.reduce((n, t) => n + backup.data[t].length, 0) }
  }

  // Categorias: por id; senão por tipo + grupo + nome; senão cria. Grupos antes das subcategorias.
  const catMap = new Map<string, string>()
  const nameOf = (rows: Row[], id: unknown) => str(rows.find((r) => str(r.id) === str(id))?.name).toLowerCase()
  const keyOf = (rows: Row[], c: Row, parentName = c.parent_id ? nameOf(rows, c.parent_id) : '') =>
    `${str(c.kind)}|${parentName}|${str(c.name).toLowerCase()}`
  const byName = new Map(current.categories.map((c) => [keyOf(current.categories, c), str(c.id)]))
  const ids = new Set(current.categories.map((c) => str(c.id)))
  const newCategories: Row[] = []
  const ordered = [...backup.data.categories].sort((a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0))
  for (const c of ordered) {
    const id = str(c.id)
    if (ids.has(id)) { catMap.set(id, id); continue }
    const key = keyOf(backup.data.categories, c)
    // Cópia antiga (sem grupo): aceita a categoria de mesmo nome e tipo em qualquer grupo, se só houver uma
    const loose = 'parent_id' in c ? [] : current.categories.filter((x) => str(x.kind) === str(c.kind) && str(x.name).toLowerCase() === str(c.name).toLowerCase())
    const same = byName.get(key) ?? (loose.length === 1 && loose[0] ? str(loose[0].id) : undefined)
    if (same) { catMap.set(id, same); continue }
    const parent = c.parent_id ? catMap.get(str(c.parent_id)) ?? null : null
    newCategories.push({ ...c, parent_id: parent })
    catMap.set(id, id)
    byName.set(key, id)
  }
  // "A receber": pessoa com o mesmo nome (sem diferenciar maiúsculas) já existe → usa a que existe
  const personByName = new Map(current.people.map((p) => [str(p.name).trim().toLowerCase(), str(p.id)]))
  const personMap = new Map<string, string>()
  for (const p of backup.data.people) {
    const same = personByName.get(str(p.name).trim().toLowerCase())
    if (same && same !== str(p.id)) personMap.set(str(p.id), same)
  }
  const mapPerson = (r: Row): Row => ('person_id' in r && r.person_id && personMap.has(str(r.person_id)) ? { ...r, person_id: personMap.get(str(r.person_id)) } : r)
  const mapCat = (r: Row): Row => mapPerson('category_id' in r && r.category_id ? { ...r, category_id: catMap.get(str(r.category_id)) ?? null } : r)

  const existing = (t: TableName) => new Set(current[t].map((r) => str(r.id)))
  const isMine = (t: TableName, r: Row): boolean => {
    switch (t) {
      case 'categories': return false
      case 'expense_comments': return r.author_id === me
      case 'household_settlements': case 'bill_payments': case 'goal_contributions': return r.created_by === me
      case 'suggestion_actions': return true // o arquivo é desta pessoa (conferido por ownerId)
      case 'budgets': case 'bills': case 'goals': return r.scope === 'household' || r.owner_id === me
      default: return r.owner_id === me
    }
  }
  const fingerprints = new Set(current.transactions.map((r) => str(r.fingerprint)).filter(Boolean))
  const budgetKeys = new Set(current.budgets.map((r) => `${str(r.scope)}|${str(r.owner_id)}|${str(r.category_id)}`))
  const paymentKeys = new Set(current.bill_payments.map((r) => `${str(r.bill_id)}|${str(r.due_date)}`))
  const actionKeys = new Set(current.suggestion_actions.map((r) => `${str(r.view)}|${str(r.key)}`))
  const restoredIds = new Map<TableName, Set<string>>()
  const has = (t: TableName, id: unknown) => existing(t).has(str(id)) || (restoredIds.get(t)?.has(str(id)) ?? false)

  for (const t of TABLE_ORDER) {
    if (t === 'categories') continue
    const seen = existing(t)
    const done = new Set<string>()
    restoredIds.set(t, done)
    for (const raw of backup.data[t]) {
      if (!isMine(t, raw)) { notYours++; continue }
      const r = mapCat(raw)
      const id = str(r.id)
      let dup = seen.has(id) || done.has(id)
      if (!dup && t === 'transactions' && r.fingerprint) dup = fingerprints.has(str(r.fingerprint))
      if (!dup && t === 'budgets') dup = budgetKeys.has(`${str(r.scope)}|${str(r.owner_id)}|${str(r.category_id)}`)
      if (!dup && t === 'bill_payments') dup = paymentKeys.has(`${str(r.bill_id)}|${str(r.due_date)}`) || !has('bills', r.bill_id)
      if (!dup && t === 'goal_contributions') dup = !has('goals', r.goal_id)
      if (!dup && t === 'expense_comments') dup = !has('transactions', r.transaction_id)
      if (!dup && t === 'people') dup = personMap.has(id)
      if (!dup && t === 'suggestion_actions') dup = actionKeys.has(`${str(r.view)}|${str(r.key)}`)
      if (dup) { skipped++; continue }
      done.add(id)
      insert[t].push(r)
    }
  }
  // Ordem dentro de cartões/contas: cartão cujo débito automático aponta para conta inexistente perde o vínculo
  insert.cards = insert.cards.map((c) => (c.payment_account_id && !has('accounts', c.payment_account_id) ? { ...c, payment_account_id: null } : c))
  insert.income_plans = insert.income_plans.map((p) => (p.account_id && !has('accounts', p.account_id) ? { ...p, account_id: null } : p))
  return { newCategories, insert, skipped, notYours }
}

// ----------------------------------------------------------------------------
// CSV (para abrir no Excel/Planilhas)
// ----------------------------------------------------------------------------
const KIND_LABEL: Record<string, string> = {
  expense: 'Gasto', income: 'Receita', refund: 'Reembolso', transfer: 'Transferência', card_payment: 'Pagamento de fatura', settlement: 'Pix de acerto',
}

/** Texto seguro para planilha: aspas e proteção contra fórmulas ("=", "+", "-", "@" no início). */
export function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Valor com vírgula decimal (padrão brasileiro). Gasto negativo, entrada positiva. */
export function csvMoney(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`
}

const SIGN: Record<string, number> = { expense: -1, income: 1, refund: 1, transfer: -1, card_payment: -1 }

export function transactionsCsv(rows: Row[], names: { category: (id: string | null) => string; source: (r: Row) => string }): string {
  const header = ['Data', 'Descrição', 'Valor', 'Tipo', 'Pessoal/Casa', 'Categoria', 'Conta ou cartão', 'Parcela', 'Fora da média', 'Observações']
  const lines = [header.join(';')]
  const sorted = [...rows].sort((a, b) => str(a.date).localeCompare(str(b.date)))
  for (const r of sorted) {
    const kind = str(r.kind)
    const sign = kind === 'settlement' ? (r.direction === 'in' ? 1 : -1) : SIGN[kind] ?? -1
    lines.push([
      formatDateBR(str(r.date)), csvCell(str(r.description)), csvMoney(sign * Number(r.amount_cents ?? 0)), KIND_LABEL[kind] ?? kind,
      r.scope === 'household' ? 'Casa' : 'Pessoal', csvCell(names.category(typeof r.category_id === 'string' ? r.category_id : null)),
      csvCell(names.source(r)), r.installment_number ? `${String(r.installment_number)}/${String(r.installment_total)}` : '',
      r.outside_average ? 'Sim' : '', csvCell(str(r.notes)),
    ].join(';'))
  }
  // BOM para o Excel reconhecer os acentos
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
