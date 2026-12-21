import { describe, expect, it } from 'vitest'
import { whoSeesMyData } from './accessSummary'

const people = [
  { id: 'e', name: 'Eduardo', role: 'admin' as const },
  { id: 'c', name: 'Camila', role: 'member' as const },
]

describe('whoSeesMyData', () => {
  it('padrão combinado: Eduardo vê os dados da Camila', () => {
    const grants = [{ owner_id: 'c', grantee_id: 'e', can_read: true, can_edit: false }]
    expect(whoSeesMyData('c', people, grants)).toEqual(['Eduardo pode ver seus dados pessoais (sem editar).'])
    expect(whoSeesMyData('e', people, grants)).toEqual([
      'Camila não vê seus dados pessoais. Vê só o que você marcar como Casa.',
    ])
  })
  it('editar', () => {
    const grants = [{ owner_id: 'e', grantee_id: 'c', can_read: true, can_edit: true }]
    expect(whoSeesMyData('e', people, grants)).toEqual(['Camila pode ver e editar seus dados pessoais.'])
  })
})
