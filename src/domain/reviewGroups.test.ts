import { describe, expect, it } from 'vitest'
import { groupForReview } from './reviewGroups'
import { applyRules } from '../import/classify'

const r = (id: string, description: string, amountCents: number, kind: 'expense' | 'income' | 'refund' | 'transfer' = 'expense') => ({ id, description, amountCents, kind })

describe('revisar em lote', () => {
  it('agrupa o mesmo estabelecimento e põe o maior grupo primeiro, com a sugestão', () => {
    const groups = groupForReview([
      r('1', 'AMAZON BR *Amazon BRS', 1000), r('2', 'Amazon Br *Amazon Brsao Paulo', 2000), r('3', 'AMAZON BR *A', 500),
      r('4', 'Loja Unica', 9000),
    ], (d) => (d.toLowerCase().includes('amazon') ? 'online' : null))
    expect(groups[0]).toMatchObject({ key: 'amazon br amazon', ids: ['1', '2'], total: 3000, kind: 'expense', suggestion: 'online' })
    expect(groups.map((g) => g.ids.length)).toEqual([2, 1, 1])
    expect(groups[1]?.total).toBe(9000) // mesmo tamanho: maior total antes
  })
  it('separa gasto de receita; estorno anda com gasto; transferência fica fora', () => {
    const groups = groupForReview([
      r('1', 'PIX TRANSF FULANO', 1000), r('2', 'PIX TRANSF FULANO', 3000, 'income'),
      r('3', 'PIX TRANSF FULANO', 500, 'refund'), r('4', 'PIX TRANSF FULANO', 700, 'transfer'),
    ], () => null)
    expect(groups.map((g) => [g.kind, g.ids])).toEqual([['expense', ['1', '3']], ['income', ['2']]])
  })
})

describe('revisar em lote: letra solta no fim do nome', () => {
  it('"AMAZON BR *A" e "AMAZON BR *B" ficam no mesmo grupo "amazon br"', () => {
    const groups = groupForReview([r('1', 'AMAZON BR *A', 100), r('2', 'AMAZON BR *B', 200)], () => null)
    expect(groups).toHaveLength(1)
    expect(groups[0]?.key).toBe('amazon br')
  })
})

describe('revisar em lote: a regra criada pelo grupo vale nas próximas importações', () => {
  it('letra solta no meio do nome fica na chave ("posto e cia"), e a regra reconhece o mesmo estabelecimento', () => {
    const [g] = groupForReview([r('1', 'POSTO E CIA 12', 100), r('2', 'POSTO E CIA 34', 100)], () => null)
    expect(g?.key).toBe('posto e cia')
    expect(applyRules('POSTO E CIA 99', [{ pattern: g?.key ?? '', categoryId: 'c', scope: null }])?.categoryId).toBe('c')
    const [a] = groupForReview([r('3', 'AMAZON BR *A', 100)], () => null)
    expect(applyRules('AMAZON BR *Z', [{ pattern: a?.key ?? '', categoryId: 'c', scope: null }])?.categoryId).toBe('c')
  })
})
