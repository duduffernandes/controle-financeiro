/** "A receber": pessoas de cada login e os recebimentos (settlement 'in' com pessoa). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'

const personSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  color: z.string(),
  archived: z.boolean(),
})
export type PersonRow = z.infer<typeof personSchema>

export const RECEIPT_METHODS = ['Pix', 'Transferência', 'Dinheiro'] as const
export type ReceiptMethod = (typeof RECEIPT_METHODS)[number]

/** Erro legível para nome repetido (índice único sem diferenciar maiúsculas). */
export class DuplicatePersonError extends Error {
  constructor() { super('Já existe uma pessoa com esse nome.') }
}

export function usePeople(ownerId: string | null) {
  return useQuery({
    queryKey: ['people', ownerId],
    enabled: ownerId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from('people').select('id, name, color, archived').eq('owner_id', ownerId ?? '')
      if (error) throw new Error(error.message)
      return z.array(personSchema).parse(data).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    },
  })
}

export function useSavePerson() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...v }: { id?: string; name?: string; color?: string; archived?: boolean }) => {
      const patch = v.name === undefined ? v : { ...v, name: v.name.trim() }
      const { error } = id
        ? await supabase.from('people').update(patch).eq('id', id)
        : await supabase.from('people').insert(patch)
      if (error?.code === '23505') throw new DuplicatePersonError()
      if (error) throw new Error(error.message)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['people'] }),
  })
}

const invalidateTx = (qc: ReturnType<typeof useQueryClient>) =>
  Promise.all(['transactions', 'people'].map((k) => qc.invalidateQueries({ queryKey: [k] })))

/** Marca de quem é o gasto (nulo = meu). Mudar a pessoa limpa a parte, a não ser que venha outra. */
export function useSetPerson() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ ids, personId, personCents = null }: { ids: string[]; personId: string | null; personCents?: number | null }) => {
      const { error } = await supabase.from('transactions')
        .update({ person_id: personId, person_cents: personId ? personCents : null }).in('id', ids)
      if (error) throw new Error(error.message)
    },
    onSettled: () => invalidateTx(qc),
  })
}

/** Registra o recebimento: entra no saldo da conta, não é receita (kind settlement). */
export function useRecordReceipt() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { personId: string; amountCents: number; date: string; accountId: string; method: ReceiptMethod; name: string }) => {
      const { error } = await supabase.from('transactions').insert({
        kind: 'settlement', direction: 'in', scope: 'personal', date: p.date, amount_cents: p.amountCents,
        account_id: p.accountId, person_id: p.personId, description: `Recebimento · ${p.name}`, notes: p.method,
      })
      if (error) throw new Error(error.message)
    },
    onSettled: () => invalidateTx(qc),
  })
}
