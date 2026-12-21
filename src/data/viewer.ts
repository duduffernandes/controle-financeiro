import { useAuth } from '../auth/AuthProvider'
import { useHousehold, type Person } from './household'

/**
 * Quem está logado e de quem mais ele pode ver dados pessoais agora
 * (permissão em access_grants + sessão com verificação em duas etapas).
 */
export function useViewer() {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : null
  const aal2 = status.kind === 'ready' && status.aal === 'aal2'
  const household = useHousehold(meId !== null)
  const people = household.data?.people ?? []
  const grants = household.data?.grants ?? []
  const me = people.find((p) => p.id === meId) ?? null
  const readable: Person[] = aal2
    ? people.filter((p) => p.id !== meId && grants.some((g) => g.owner_id === p.id && g.grantee_id === meId && g.can_read))
    : []
  const canEdit = (ownerId: string) =>
    ownerId === meId || (aal2 && grants.some((g) => g.owner_id === ownerId && g.grantee_id === meId && g.can_edit))
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? 'Alguém'
  return { meId, me, people, readable, canEdit, nameOf, household }
}
