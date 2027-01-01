import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import type { IncomePlan } from '../domain/incomePlans'

const rowSchema = z.object({
  id: z.uuid(),
  owner_id: z.uuid(),
  description: z.string(),
  amount_cents: z.number().int(),
  varies: z.boolean(),
  day: z.number().int(),
  account_id: z.uuid().nullable(),
  archived: z.boolean(),
  created_at: z.string(),
})
export type IncomePlanRow = z.infer<typeof rowSchema>

export const toIncomePlan = (r: IncomePlanRow): IncomePlan =>
  ({ id: r.id, description: r.description, amountCents: r.amount_cents, varies: r.varies, day: r.day, archived: r.archived })

/** Entradas previstas da pessoa (pessoais). */
export function useIncomePlans(ownerId: string | null) {
  return useQuery({
    queryKey: ['income_plans', ownerId],
    enabled: ownerId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from('income_plans')
        .select('id, owner_id, description, amount_cents, varies, day, account_id, archived, created_at').eq('owner_id', ownerId ?? '').order('day')
      if (error) throw new Error(error.message)
      return z.array(rowSchema).parse(data)
    },
  })
}

export type IncomePlanInput = { description: string; amount_cents: number; varies: boolean; day: number; account_id: string | null }

/** Cria (sem id) ou altera (com id). */
export function useSaveIncomePlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...row }: IncomePlanInput & { id?: string }) => {
      const { error } = id
        ? await supabase.from('income_plans').update(row).eq('id', id)
        : await supabase.from('income_plans').insert(row)
      if (error) throw new Error(error.message)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['income_plans'] }),
  })
}

export function useArchiveIncomePlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      const { error } = await supabase.from('income_plans').update({ archived }).eq('id', id)
      if (error) throw new Error(error.message)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['income_plans'] }),
  })
}
