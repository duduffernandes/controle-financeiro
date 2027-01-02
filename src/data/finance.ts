import { commentSummary } from '../domain/casa'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { renamePlan } from '../domain/ruleEditor'
import { supabase } from '../lib/supabase'
import type { Tx } from '../domain/types'

// ----------------------------------------------------------------------------
// Esquemas (validam o que vem do banco)
// ----------------------------------------------------------------------------
const categorySchema = z.object({
  id: z.uuid(),
  household_id: z.uuid(),
  name: z.string(),
  kind: z.enum(['expense', 'income']),
  sort_order: z.number(),
  archived: z.boolean(),
  parent_id: z.uuid().nullable(),
  icon: z.string(),
  color: z.string(),
})
export type Category = z.infer<typeof categorySchema>

const accountSchema = z.object({
  id: z.uuid(),
  owner_id: z.uuid(),
  institution: z.string(),
  nickname: z.string(),
  type: z.enum(['checking', 'savings', 'investment', 'cash']),
  reference_balance_cents: z.number().int(),
  reference_date: z.string(),
  archived: z.boolean(),
  /** Limite da conta (cheque especial); nulo = não informado */
  overdraft_limit_cents: z.number().int().nullable().default(null),
})
export type AccountRow = z.infer<typeof accountSchema>

const cardSchema = z.object({
  id: z.uuid(),
  owner_id: z.uuid(),
  institution: z.string(),
  nickname: z.string(),
  last4: z.string().nullable(),
  closing_day: z.number().int(),
  due_day: z.number().int(),
  payment_account_id: z.uuid().nullable(),
  archived: z.boolean(),
  /** Limite total de crédito; nulo = não informado */
  credit_limit_cents: z.number().int().nullable().default(null),
})
export type CardRow = z.infer<typeof cardSchema>

const txSchema = z.object({
  id: z.uuid(),
  owner_id: z.uuid(),
  kind: z.enum(['expense', 'income', 'refund', 'transfer', 'card_payment', 'settlement']),
  scope: z.enum(['personal', 'household']),
  date: z.string(),
  amount_cents: z.number().int(),
  account_id: z.uuid().nullable(),
  card_id: z.uuid().nullable(),
  transfer_account_id: z.uuid().nullable(),
  direction: z.enum(['in', 'out']).nullable(),
  category_id: z.uuid().nullable(),
  description: z.string(),
  notes: z.string().nullable(),
  installment_group_id: z.uuid().nullable(),
  installment_number: z.number().int().nullable(),
  installment_total: z.number().int().nullable(),
  outside_average: z.boolean(),
  import_batch_id: z.uuid().nullable(),
  external_id: z.string().nullable(),
  fingerprint: z.string().nullable(),
  needs_review: z.boolean(),
  invoice_due: z.string().nullable(),
  person_id: z.uuid().nullable().default(null),
  person_cents: z.number().int().nullable().default(null),
})
export type TxRow = z.infer<typeof txSchema>

const householdExpenseSchema = z.object({
  transaction_id: z.uuid(),
  paid_by: z.uuid(),
  date: z.string(),
  description: z.string(),
  amount_cents: z.number().int(),
  category_id: z.uuid().nullable(),
  installment_number: z.number().int().nullable(),
  installment_total: z.number().int().nullable(),
  outside_average: z.boolean(),
})
export type HouseholdExpense = z.infer<typeof householdExpenseSchema>

const commentSchema = z.object({
  id: z.uuid(),
  transaction_id: z.uuid(),
  author_id: z.uuid(),
  kind: z.enum(['comment', 'dispute', 'resolved']),
  body: z.string(),
  created_at: z.string(),
})
export type ExpenseComment = z.infer<typeof commentSchema>

export function toTx(r: TxRow): Tx {
  return {
    id: r.id,
    ownerId: r.owner_id,
    kind: r.kind,
    scope: r.scope,
    date: r.date,
    amountCents: r.amount_cents,
    accountId: r.account_id,
    cardId: r.card_id,
    transferAccountId: r.transfer_account_id,
    direction: r.direction,
    categoryId: r.category_id,
    description: r.description,
    installmentNumber: r.installment_number,
    installmentTotal: r.installment_total,
    invoiceDue: r.invoice_due,
    personId: r.person_id,
    personCents: r.person_cents,
    outsideAverage: r.outside_average,
  }
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

// ----------------------------------------------------------------------------
// Leituras
// ----------------------------------------------------------------------------
export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const { data, error } = await supabase.from('categories').select('*').order('sort_order').order('name')
      fail(error)
      return z.array(categorySchema).parse(data)
    },
  })
}

export function useAccounts(ownerId: string | null) {
  return useQuery({
    queryKey: ['accounts', ownerId],
    enabled: ownerId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from('accounts').select('*').eq('owner_id', ownerId ?? '').order('created_at')
      fail(error)
      return z.array(accountSchema).parse(data)
    },
  })
}

export function useCards(ownerId: string | null) {
  return useQuery({
    queryKey: ['cards', ownerId],
    enabled: ownerId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from('cards').select('*').eq('owner_id', ownerId ?? '').order('created_at')
      fail(error)
      return z.array(cardSchema).parse(data)
    },
  })
}

/** Todos os lançamentos de uma pessoa (o volume de um casal cabe com folga). */
export function useTransactions(ownerId: string | null) {
  return useQuery({
    queryKey: ['transactions', ownerId],
    enabled: ownerId !== null,
    queryFn: async () => {
      const all: TxRow[] = []
      const page = 1000
      for (let from = 0; ; from += page) {
        const { data, error } = await supabase
          .from('transactions')
          .select('id, owner_id, kind, scope, date, amount_cents, account_id, card_id, transfer_account_id, direction, category_id, description, notes, installment_group_id, installment_number, installment_total, outside_average, import_batch_id, external_id, fingerprint, needs_review, invoice_due, person_id, person_cents')
          .eq('owner_id', ownerId ?? '')
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(from, from + page - 1)
        fail(error)
        const rows = z.array(txSchema).parse(data)
        all.push(...rows)
        if (rows.length < page) break
      }
      return all
    },
  })
}

export function useHouseholdExpenses() {
  return useQuery({
    queryKey: ['household_expenses'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('household_expenses')
        .select('transaction_id, paid_by, date, description, amount_cents, category_id, installment_number, installment_total, outside_average')
        .order('date', { ascending: false })
      fail(error)
      return z.array(householdExpenseSchema).parse(data)
    },
  })
}

export function useComments(transactionId: string | null) {
  return useQuery({
    queryKey: ['comments', transactionId],
    enabled: transactionId !== null,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expense_comments')
        .select('id, transaction_id, author_id, kind, body, created_at')
        .eq('transaction_id', transactionId ?? '')
        .order('created_at')
      fail(error)
      return z.array(commentSchema).parse(data)
    },
  })
}

/** Quantidade de comentários/contestações por gasto da casa (e quem contestou, se ainda aberto). */
export function useCommentCounts() {
  return useQuery({
    queryKey: ['comments', 'counts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('expense_comments').select('transaction_id, kind, author_id, created_at').order('created_at')
      fail(error)
      return commentSummary(z.array(z.object({ transaction_id: z.uuid(), kind: z.string(), author_id: z.uuid(), created_at: z.string() })).parse(data))
    },
  })
}

// ----------------------------------------------------------------------------
// Escritas
// ----------------------------------------------------------------------------
function useInvalidate() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ['transactions', 'accounts', 'cards', 'household_expenses', 'categories', 'comments'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
}

export type AccountInput = Omit<AccountRow, 'id' | 'owner_id' | 'archived' | 'overdraft_limit_cents'> & { archived?: boolean; overdraft_limit_cents?: number | null }
export function useSaveAccount() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ id, ...input }: AccountInput & { id?: string }) => {
      const { error } = id
        ? await supabase.from('accounts').update(input).eq('id', id)
        : await supabase.from('accounts').insert(input)
      fail(error)
    },
    onSettled: invalidate,
  })
}

export type CardInput = Omit<CardRow, 'id' | 'owner_id' | 'archived' | 'credit_limit_cents'> & { archived?: boolean; credit_limit_cents?: number | null }
export function useSaveCard() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ id, ...input }: CardInput & { id?: string }) => {
      const { error } = id
        ? await supabase.from('cards').update(input).eq('id', id)
        : await supabase.from('cards').insert(input)
      fail(error)
    },
    onSettled: invalidate,
  })
}

export type TxInsert = Omit<TxRow, 'id' | 'owner_id' | 'installment_group_id' | 'import_batch_id' | 'external_id' | 'fingerprint' | 'needs_review' | 'invoice_due' | 'person_id' | 'person_cents'> & {
  person_id?: string | null
  person_cents?: number | null
  installment_group_id?: string | null
  owner_id?: string
  import_batch_id?: string | null
  invoice_due?: string | null
  external_id?: string | null
  fingerprint?: string | null
  needs_review?: boolean
  original_description?: string | null
}
export function useInsertTransactions() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (rows: TxInsert[]) => {
      const { error } = await supabase.from('transactions').insert(rows)
      fail(error)
    },
    onSettled: invalidate,
  })
}

export function useUpdateTransaction() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ id, ...patch }: Partial<TxRow> & { id: string }) => {
      const { error } = await supabase.from('transactions').update(patch).eq('id', id)
      fail(error)
    },
    onSettled: invalidate,
  })
}

/** Exclui e devolve as linhas apagadas (para "Desfazer"). */
export function useDeleteTransactions() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const { data, error } = await supabase.from('transactions').delete().in('id', ids).select('*')
      fail(error)
      return (data ?? []) as Record<string, unknown>[]
    },
    onSettled: invalidate,
  })
}

/** Reinsere linhas excluídas (desfazer), sem campos gerados pelo banco. */
export function useRestoreTransactions() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (rows: Record<string, unknown>[]) => {
      const generated = ['household_id', 'created_at', 'updated_at', 'created_by']
      const clean = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !generated.includes(k))))
      const { error } = await supabase.from('transactions').insert(clean)
      fail(error)
    },
    onSettled: invalidate,
  })
}

export function useSaveCategory() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (c: {
      id?: string; household_id: string; name: string; kind: 'expense' | 'income'; archived?: boolean
      parent_id?: string | null; icon?: string; color?: string
    }) => {
      const { id, ...rest } = c
      const patch: Record<string, unknown> = { name: rest.name, archived: rest.archived ?? false }
      if (rest.icon !== undefined) patch.icon = rest.icon
      if (rest.color !== undefined) patch.color = rest.color
      // Mover subcategoria: muda só o grupo (o banco confere tipo, um nível e nome repetido)
      if (rest.parent_id !== undefined) patch.parent_id = rest.parent_id
      if (id) {
        const { error } = await supabase.from('categories').update(patch).eq('id', id)
        fail(error)
        return id
      }
      const { data, error } = await supabase.from('categories').insert(rest).select('id').single<{ id: string }>()
      fail(error)
      return data?.id ?? ''
    },
    onSettled: invalidate,
  })
}

export function useAddComment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (c: { transaction_id: string; body: string; kind: 'comment' | 'dispute' | 'resolved' }) => {
      const { error } = await supabase.from('expense_comments').insert(c)
      fail(error)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['comments'] }),
  })
}

// ----------------------------------------------------------------------------
// Fase 3: importação, regras e edição em lote
// ----------------------------------------------------------------------------
const batchSchema = z.object({
  id: z.uuid(),
  account_id: z.uuid().nullable(),
  card_id: z.uuid().nullable(),
  format: z.string(),
  bank: z.string().nullable(),
  period_start: z.string().nullable(),
  period_end: z.string().nullable(),
  row_count: z.number().int(),
  created_at: z.string(),
  file_name: z.string().nullable().default(null),
  new_count: z.number().int().default(0),
  existing_count: z.number().int().default(0),
  changed_count: z.number().int().default(0),
  doubt_count: z.number().int().default(0),
  pending_count: z.number().int().default(0),
})
export type ImportBatch = z.infer<typeof batchSchema>

const ruleSchema = z.object({
  id: z.uuid(), pattern: z.string(), category_id: z.uuid().nullable(), scope: z.enum(['personal', 'household']).nullable(),
  kind: z.enum(['expense', 'income', 'refund', 'transfer', 'card_payment', 'settlement']).nullable(),
  /** "A receber": regra "sempre de <pessoa>" (gasto) ou de recebimento (kind settlement) */
  person_id: z.uuid().nullable().default(null),
  rename_to: z.string().nullable().default(null),
  use_count: z.number(), last_used_at: z.string().nullable(), created_at: z.string(),
})
export type CategoryRuleRow = z.infer<typeof ruleSchema>
/** Tipos que uma regra pode lembrar (ideia 7) */
export type RuleKind = NonNullable<CategoryRuleRow['kind']>

const templateSchema = z.object({ id: z.uuid(), name: z.string(), config: z.record(z.string(), z.unknown()) })
export type TemplateRow = z.infer<typeof templateSchema>

export function useImportBatches(ownerId: string | null) {
  return useQuery({
    queryKey: ['import_batches', ownerId],
    enabled: ownerId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from('import_batches').select('id, account_id, card_id, format, bank, period_start, period_end, row_count, created_at, file_name, new_count, existing_count, changed_count, doubt_count, pending_count')
        .eq('owner_id', ownerId ?? '').order('created_at', { ascending: false })
      fail(error)
      return z.array(batchSchema).parse(data)
    },
  })
}

export function useCategoryRules(ownerId: string | null) {
  return useQuery({
    queryKey: ['category_rules', ownerId],
    enabled: ownerId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from('category_rules').select('id, pattern, category_id, scope, kind, person_id, rename_to, use_count, last_used_at, created_at').eq('owner_id', ownerId ?? '')
      fail(error)
      return z.array(ruleSchema).parse(data)
    },
  })
}

export function useImportTemplates(ownerId: string | null) {
  return useQuery({
    queryKey: ['import_templates', ownerId],
    enabled: ownerId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from('import_templates').select('id, name, config').eq('owner_id', ownerId ?? '').order('name')
      fail(error)
      return z.array(templateSchema).parse(data)
    },
  })
}

export function useSaveTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (t: { name: string; config: Record<string, unknown> }) => {
      const { error } = await supabase.from('import_templates').upsert(t, { onConflict: 'owner_id,name' })
      fail(error)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['import_templates'] }),
  })
}

export function useSaveRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (r: { pattern: string; category_id: string | null; scope?: 'personal' | 'household' | null; kind?: RuleKind | null; person_id?: string | null; rename_to?: string | null }) => {
      const { error } = await supabase.from('category_rules').upsert(r, { onConflict: 'owner_id,pattern' })
      fail(error)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['category_rules'] }),
  })
}

/** Conta o uso das regras depois de uma importação (só as linhas que ficaram com a categoria da regra). */
export function useMarkRulesUsed() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (uses: { id: string; count: number }[]) => {
      const now = new Date().toISOString()
      for (const u of uses) {
        const { error } = await supabase.from('category_rules').update({ use_count: u.count, last_used_at: now }).eq('id', u.id)
        fail(error)
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['category_rules'] }),
  })
}

/** Cria (sem id) ou edita (com id) uma regra pelo editor de Ajustes. */
export function useEditRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...r }: { id?: string; pattern: string; category_id: string | null; scope: 'personal' | 'household' | null; kind?: RuleKind | null; person_id?: string | null; rename_to?: string | null }) => {
      const { error } = id
        ? await supabase.from('category_rules').update(r).eq('id', id)
        : await supabase.from('category_rules').insert(r)
      fail(error)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['category_rules'] }),
  })
}

export function useDeleteRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('category_rules').delete().eq('id', id)
      fail(error)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['category_rules'] }),
  })
}

/** "Desfazer" do A revisar: apaga a regra que acabou de ser criada (pelo padrão, da própria pessoa). */
export function useDeleteRuleByPattern() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ ownerId, pattern }: { ownerId: string; pattern: string }) => {
      const { error } = await supabase.from('category_rules').delete().eq('owner_id', ownerId).eq('pattern', pattern)
      fail(error)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['category_rules'] }),
  })
}

export interface ImportPlan {
  batch: { account_id: string | null; card_id: string | null; format: 'ofx' | 'csv' | 'pdf' | 'xlsx'; bank: string | null; period_start: string | null; period_end: string | null }
  inserts: TxInsert[]
  /** Lançamentos manuais confirmados como o mesmo do extrato */
  links: { id: string; fingerprint: string; external_id: string | null; original_description: string }[]
}

/** Salva uma importação confirmada. Devolve quantos entraram e quantos o banco recusou como duplicados. */
export function useRunImport() {
  const invalidate = useInvalidate()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (plan: ImportPlan) => {
      const { data: batch, error: e1 } = await supabase.from('import_batches')
        .insert({ ...plan.batch, row_count: plan.inserts.length }).select('id').single<{ id: string }>()
      fail(e1)
      if (!batch) throw new Error('Lote não criado')
      let inserted = 0
      for (let i = 0; i < plan.inserts.length; i += 500) {
        const chunk = plan.inserts.slice(i, i + 500).map((r) => ({ ...r, import_batch_id: batch.id }))
        const { data, error } = await supabase.from('transactions')
          .upsert(chunk, { onConflict: 'owner_id,fingerprint', ignoreDuplicates: true }).select('id')
        fail(error)
        inserted += data?.length ?? 0
      }
      for (const l of plan.links) {
        const { error } = await supabase.from('transactions')
          .update({ fingerprint: l.fingerprint, external_id: l.external_id, original_description: l.original_description }).eq('id', l.id)
        fail(error)
      }
      // Lote vazio (tudo já existia) não fica no histórico
      if (inserted === 0) await supabase.from('import_batches').delete().eq('id', batch.id)
      else await supabase.from('import_batches').update({ row_count: inserted }).eq('id', batch.id)
      return { batchId: batch.id, inserted, skipped: plan.inserts.length - inserted, linked: plan.links.length }
    },
    onSettled: () => Promise.all([invalidate(), qc.invalidateQueries({ queryKey: ['import_batches'] })]),
  })
}

export function useUndoImport() {
  const invalidate = useInvalidate()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (batchId: string) => {
      const { error } = await supabase.from('import_batches').delete().eq('id', batchId)
      fail(error)
    },
    onSettled: () => Promise.all([invalidate(), qc.invalidateQueries({ queryKey: ['import_batches'] })]),
  })
}

export function useUpdateAccountReference() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (p: { id: string; cents: number; date: string }) => {
      const { error } = await supabase.from('accounts').update({ reference_balance_cents: p.cents, reference_date: p.date }).eq('id', p.id)
      fail(error)
    },
    onSettled: invalidate,
  })
}

/** Limite lido da fatura (cartão) ou do extrato (conta). */
export function useUpdateLimit() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (p: { kind: 'card' | 'account'; id: string; cents: number }) => {
      const { error } = p.kind === 'card'
        ? await supabase.from('cards').update({ credit_limit_cents: p.cents }).eq('id', p.id)
        : await supabase.from('accounts').update({ overdraft_limit_cents: p.cents }).eq('id', p.id)
      fail(error)
    },
    onSettled: invalidate,
  })
}

/** Edição em lote: mesma alteração em vários lançamentos. */
export function useBulkUpdate() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: Partial<Pick<TxRow, 'category_id' | 'scope' | 'needs_review' | 'outside_average' | 'person_id' | 'person_cents'>> }) => {
      const { error } = await supabase.from('transactions').update(patch).in('id', ids)
      fail(error)
    },
    onSettled: invalidate,
  })
}

/** "A revisar": troca o tipo (pagamento de fatura, transferência) — um patch por lançamento (`reclassifyPatch`). */
export function useReclassify() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (items: { id: string; patch: Record<string, unknown> }[]) => {
      for (let i = 0; i < items.length; i += 10) {
        const res = await Promise.all(items.slice(i, i + 10).map((x) => supabase.from('transactions').update(x.patch).eq('id', x.id)))
        for (const r of res) fail(r.error)
      }
    },
    onSettled: invalidate,
  })
}

/** "Mostrar com este nome" nos lançamentos antigos: troca a descrição e guarda a antiga (`renamePlan`). */
export function useRenameTransactions() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async ({ name, ids }: { name: string; ids: string[] }): Promise<number> => {
      const description = name.trim().slice(0, 120)
      let done = 0
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await supabase.from('transactions').select('id, description, original_description').in('id', ids.slice(i, i + 200))
        fail(error)
        const plan = renamePlan(z.array(z.object({ id: z.string(), description: z.string(), original_description: z.string().nullable() })).parse(data), description)
        if (plan.keepOriginal.length) {
          const r = await supabase.from('transactions').update({ description }).in('id', plan.keepOriginal)
          fail(r.error)
        }
        for (let j = 0; j < plan.saveOriginal.length; j += 10) {
          const res = await Promise.all(plan.saveOriginal.slice(j, j + 10).map((x) =>
            supabase.from('transactions').update({ description, original_description: x.original.slice(0, 300) }).eq('id', x.id)))
          for (const r of res) fail(r.error)
        }
        done += plan.keepOriginal.length + plan.saveOriginal.length
      }
      return done
    },
    onSettled: invalidate,
  })
}

// ----------------------------------------------------------------------------
// Fase 4: acerto da casa
// ----------------------------------------------------------------------------
const settlementSchema = z.object({
  id: z.uuid(), from_id: z.uuid(), to_id: z.uuid(), amount_cents: z.number().int(),
  date: z.string(), note: z.string().nullable(), created_by: z.uuid(), created_at: z.string(),
})
export type SettlementRow = z.infer<typeof settlementSchema>

const monthCloseSchema = z.object({
  month: z.string(), paid: z.record(z.string(), z.number().int()), total_cents: z.number().int(),
  closed_by: z.uuid(), closed_at: z.string(),
})
export type MonthCloseRow = z.infer<typeof monthCloseSchema>

export function useSettlements() {
  return useQuery({
    queryKey: ['household_settlements'],
    queryFn: async () => {
      const { data, error } = await supabase.from('household_settlements')
        .select('id, from_id, to_id, amount_cents, date, note, created_by, created_at').order('date', { ascending: false })
      fail(error)
      return z.array(settlementSchema).parse(data)
    },
  })
}

export function useMonthCloses() {
  return useQuery({
    queryKey: ['household_months'],
    queryFn: async () => {
      const { data, error } = await supabase.from('household_months').select('month, paid, total_cents, closed_by, closed_at').order('month')
      fail(error)
      return z.array(monthCloseSchema).parse(data)
    },
  })
}

export function useAddSettlement() {
  const qc = useQueryClient()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (p: { from_id: string; to_id: string; amount_cents: number; date: string; note: string | null; myAccountId: string | null; meIsPayer: boolean }) => {
      const { error } = await supabase.from('household_settlements')
        .insert({ from_id: p.from_id, to_id: p.to_id, amount_cents: p.amount_cents, date: p.date, note: p.note })
      fail(error)
      // Opcional: o mesmo Pix na MINHA conta (pessoal), para o saldo bancário bater
      if (p.myAccountId) {
        const { error: e2 } = await supabase.from('transactions').insert({
          kind: 'settlement', scope: 'personal', date: p.date, amount_cents: p.amount_cents, account_id: p.myAccountId,
          direction: p.meIsPayer ? 'out' : 'in', description: 'Pix de acerto da casa',
        })
        fail(e2)
      }
    },
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ['household_settlements'] }), invalidate()]),
  })
}

export function useDeleteSettlement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from('household_settlements').delete().eq('id', id).select('id')
      fail(error)
      if (!data?.length) throw new Error('Só quem registrou pode desfazer.')
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['household_settlements'] }),
  })
}

export function useCloseMonth() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (month: string) => {
      const { error } = await supabase.from('household_months').insert({ month })
      fail(error)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['household_months'] }),
  })
}

export function useReopenMonth() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (month: string) => {
      const { data, error } = await supabase.from('household_months').delete().eq('month', month).select('month')
      fail(error)
      if (!data?.length) throw new Error('Só quem fechou pode reabrir, e só no mesmo dia.')
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['household_months'] }),
  })
}

// ----------------------------------------------------------------------------
// Fase 5: planejamento (orçamentos, contas a pagar, metas)
// ----------------------------------------------------------------------------
const scopeFields = { id: z.uuid(), scope: z.enum(['personal', 'household']), owner_id: z.uuid().nullable() }

const budgetSchema = z.object({ ...scopeFields, category_id: z.uuid(), limit_cents: z.number().int() })
export type BudgetRow = z.infer<typeof budgetSchema>

const billSchema = z.object({
  ...scopeFields, description: z.string(), amount_cents: z.number().int(), estimated: z.boolean(),
  first_due: z.string(), recurrence: z.enum(['none', 'monthly', 'yearly']), end_date: z.string().nullable(),
  category_id: z.uuid().nullable(), card_id: z.uuid().nullable(), payer_id: z.uuid().nullable(), archived: z.boolean(),
})
export type BillRow = z.infer<typeof billSchema>

const billPaymentSchema = z.object({ id: z.uuid(), bill_id: z.uuid(), due_date: z.string(), paid_on: z.string(), amount_cents: z.number().int(), created_by: z.uuid() })
export type BillPaymentRow = z.infer<typeof billPaymentSchema>

const goalSchema = z.object({ ...scopeFields, name: z.string(), target_cents: z.number().int(), target_date: z.string().nullable(), archived: z.boolean() })
export type GoalRow = z.infer<typeof goalSchema>

const contributionSchema = z.object({ id: z.uuid(), goal_id: z.uuid(), date: z.string(), amount_cents: z.number().int(), note: z.string().nullable(), created_by: z.uuid() })
export type ContributionRow = z.infer<typeof contributionSchema>

function useList<T>(table: string, columns: string, schema: z.ZodType<T>, order: string) {
  return useQuery({
    queryKey: [table],
    queryFn: async () => {
      const { data, error } = await supabase.from(table).select(columns).order(order)
      fail(error)
      return z.array(schema).parse(data)
    },
  })
}

export const useBudgets = () => useList('budgets', 'id, scope, owner_id, category_id, limit_cents', budgetSchema, 'created_at')
export const useBills = () => useList('bills', 'id, scope, owner_id, description, amount_cents, estimated, first_due, recurrence, end_date, category_id, card_id, payer_id, archived', billSchema, 'first_due')
export const useBillPayments = () => useList('bill_payments', 'id, bill_id, due_date, paid_on, amount_cents, created_by', billPaymentSchema, 'due_date')
export const useGoals = () => useList('goals', 'id, scope, owner_id, name, target_cents, target_date, archived', goalSchema, 'created_at')
export const useContributions = () => useList('goal_contributions', 'id, goal_id, date, amount_cents, note, created_by', contributionSchema, 'date')

function useWrite(tables: string[]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (op: { table: string; kind: 'insert' | 'update' | 'delete'; id?: string; values?: Record<string, unknown> }) => {
      const q = supabase.from(op.table)
      if (op.kind === 'insert') {
        const { error } = await q.insert(op.values ?? {})
        fail(error)
      } else if (op.kind === 'update') {
        const { data, error } = await q.update(op.values ?? {}).eq('id', op.id ?? '').select('id')
        fail(error)
        if (!data?.length) throw new Error('Sem permissão para alterar.')
      } else {
        const { data, error } = await q.delete().eq('id', op.id ?? '').select('id')
        fail(error)
        if (!data?.length) throw new Error('Sem permissão para excluir.')
      }
    },
    onSettled: () => Promise.all(tables.map((t) => qc.invalidateQueries({ queryKey: [t] }))),
  })
}

export const useWriteBudget = () => useWrite(['budgets'])
export const useWriteBill = () => useWrite(['bills', 'bill_payments'])
export const useWriteGoal = () => useWrite(['goals', 'goal_contributions'])

// ----------------------------------------------------------------------------
// Fase 6: decisões sobre sugestões de economia
// ----------------------------------------------------------------------------
const targetSchema = z.union([
  z.object({ type: z.literal('merchant'), key: z.string() }),
  z.object({ type: z.literal('merchants'), keys: z.array(z.string()) }),
  z.object({ type: z.literal('category'), id: z.string() }),
  z.object({ type: z.literal('fees') }),
  z.object({ type: z.literal('none') }),
])
const suggestionActionSchema = z.object({
  id: z.uuid(), view: z.enum(['personal', 'household']), key: z.string(), status: z.enum(['doing', 'snoozed', 'ignored']),
  snoozed_until: z.string().nullable(), title: z.string(), baseline_cents: z.number().int().nullable(),
  estimate_cents: z.number().int().nullable(), target: targetSchema, started_on: z.string(),
})
export type SuggestionAction = z.infer<typeof suggestionActionSchema>

export const useSuggestionActions = () =>
  useList('suggestion_actions', 'id, view, key, status, snoozed_until, title, baseline_cents, estimate_cents, target, started_on', suggestionActionSchema, 'created_at')

export function useDecideSuggestion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (op: { remove: string } | { upsert: Omit<SuggestionAction, 'id'> }) => {
      if ('remove' in op) {
        const { error } = await supabase.from('suggestion_actions').delete().eq('id', op.remove)
        fail(error)
      } else {
        const { error } = await supabase.from('suggestion_actions').upsert(op.upsert, { onConflict: 'owner_id,view,key' })
        fail(error)
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['suggestion_actions'] }),
  })
}
