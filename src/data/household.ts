import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'

const member = z.object({ user_id: z.uuid(), role: z.enum(['admin', 'member']), household_id: z.uuid() })
const profile = z.object({ user_id: z.uuid(), display_name: z.string() })
const grant = z.object({ owner_id: z.uuid(), grantee_id: z.uuid(), can_read: z.boolean(), can_edit: z.boolean() })
const household = z.object({ id: z.uuid(), name: z.string() })

export type Grant = z.infer<typeof grant>
export interface Person {
  id: string
  name: string
  role: 'admin' | 'member'
}
export interface HouseholdData {
  household: z.infer<typeof household>
  people: Person[]
  grants: Grant[]
}

export function useHousehold(enabled = true) {
  return useQuery({
    queryKey: ['household'],
    enabled,
    queryFn: async (): Promise<HouseholdData | null> => {
      const [h, m, p, g] = await Promise.all([
        supabase.from('households').select('id, name'),
        supabase.from('household_members').select('user_id, role, household_id'),
        supabase.from('profiles').select('user_id, display_name'),
        supabase.from('access_grants').select('owner_id, grantee_id, can_read, can_edit'),
      ])
      const err = h.error ?? m.error ?? p.error ?? g.error
      if (err) throw new Error(err.message)
      const households = z.array(household).parse(h.data)
      const first = households[0]
      if (!first) return null
      const profiles = z.array(profile).parse(p.data)
      const people = z.array(member).parse(m.data).map((row) => ({
        id: row.user_id,
        role: row.role,
        name: profiles.find((x) => x.user_id === row.user_id)?.display_name ?? 'Sem nome',
      }))
      return { household: first, people, grants: z.array(grant).parse(g.data) }
    },
  })
}

export function grantFor(grants: Grant[], ownerId: string, granteeId: string) {
  return grants.find((g) => g.owner_id === ownerId && g.grantee_id === granteeId) ?? {
    owner_id: ownerId, grantee_id: granteeId, can_read: false, can_edit: false,
  }
}

export function useSetGrant() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (g: Grant) => {
      const { error } = await supabase.rpc('set_access_grant', {
        p_owner: g.owner_id, p_grantee: g.grantee_id, p_can_read: g.can_read, p_can_edit: g.can_edit,
      })
      if (error) throw new Error(error.message)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['household'] }),
  })
}

export function useUpdateMyName() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, name }: { userId: string; name: string }) => {
      const { error } = await supabase.from('profiles').update({ display_name: name }).eq('user_id', userId)
      if (error) throw new Error(error.message)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['household'] }),
  })
}
