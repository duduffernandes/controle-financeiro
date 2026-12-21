import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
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
          .select('id, owner_id, kind, scope, date, amount_cents, account_id, card_id, transfer_account_id, direction, category_id, description, notes, installment_group_id, installment_number, installment_total, outside_average')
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

/** Quantidade de comentários/contestações por gasto da casa. */
export function useCommentCounts() {
  return useQuery({
    queryKey: ['comments', 'counts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('expense_comments').select('transaction_id, kind')
      fail(error)
      const rows = z.array(z.object({ transaction_id: z.uuid(), kind: z.string() })).parse(data)
      const out = new Map<string, { total: number; disputed: boolean }>()
      for (const r of rows) {
        const c = out.get(r.transaction_id) ?? { total: 0, disputed: false }
        c.total += 1
        if (r.kind === 'dispute') c.disputed = true
        if (r.kind === 'resolved') c.disputed = false
        out.set(r.transaction_id, c)
      }
      return out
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

export type AccountInput = Omit<AccountRow, 'id' | 'owner_id' | 'archived'> & { archived?: boolean }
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

export type CardInput = Omit<CardRow, 'id' | 'owner_id' | 'archived'> & { archived?: boolean }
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

export type TxInsert = Omit<TxRow, 'id' | 'owner_id' | 'installment_group_id'> & {
  installment_group_id?: string | null
  owner_id?: string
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
    mutationFn: async (c: { id?: string; household_id: string; name: string; kind: 'expense' | 'income'; archived?: boolean }) => {
      const { id, ...rest } = c
      const { error } = id
        ? await supabase.from('categories').update({ name: rest.name, archived: rest.archived ?? false }).eq('id', id)
        : await supabase.from('categories').insert(rest)
      fail(error)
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
