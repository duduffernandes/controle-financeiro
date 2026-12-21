import type { Grant, Person } from '../data/household'

/** Frases claras sobre quem vê o quê dos dados pessoais de "me". Função pura e testada. */
export function whoSeesMyData(meId: string, people: Person[], grants: Grant[]): string[] {
  const others = people.filter((p) => p.id !== meId)
  return others.map((other) => {
    const g = grants.find((x) => x.owner_id === meId && x.grantee_id === other.id)
    if (g?.can_edit) return `${other.name} pode ver e editar seus dados pessoais.`
    if (g?.can_read) return `${other.name} pode ver seus dados pessoais (sem editar).`
    return `${other.name} não vê seus dados pessoais. Vê só o que você marcar como Casa.`
  })
}
