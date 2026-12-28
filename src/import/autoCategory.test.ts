import { describe, expect, it } from 'vitest'
import { autoCategory } from './autoCategory'
import type { CatLite } from '../domain/categoryTree'

const c = (id: string, name: string, parent_id: string | null, archived = false): CatLite =>
  ({ id, name, kind: 'expense', parent_id, icon: 'dots', color: 'slate', archived, sort_order: 100 })
const cats: CatLite[] = [
  c('ali', 'Alimentação', null), c('deliv', 'Delivery', 'ali'), c('pad', 'Padaria e lanches', 'ali'), c('merc', 'Mercado', 'ali'),
  c('tra', 'Transporte', null), c('comb', 'Combustível', 'tra'), c('app', 'App e táxi', 'tra'),
  c('ass', 'Assinaturas', null), c('str', 'Streaming', 'ass'),
  c('sau', 'Saúde', null), c('farm', 'Farmácia', 'sau'), c('acad', 'Academia e esporte', 'sau'),
  c('fin', 'Financeiro', null), c('iof', 'IOF', 'fin'), c('anu', 'Anuidade', 'fin', true),
  c('pets', 'Pets', null),
]

describe('sugestão automática de categoria', () => {
  it('reconhece estabelecimentos comuns', () => {
    expect(autoCategory('IFOOD *RESTAURANTE X', cats)).toBe('deliv')
    expect(autoCategory('POSTO IPIRANGA 123', cats)).toBe('comb')
    expect(autoCategory('UBER *TRIP', cats)).toBe('app')
    expect(autoCategory('99APP *CORRIDA', cats)).toBe('app')
    expect(autoCategory('NETFLIX.COM', cats)).toBe('str')
    expect(autoCategory('DROGASIL 0045', cats)).toBe('farm')
    expect(autoCategory('SMART FIT', cats)).toBe('acad')
    expect(autoCategory('IOF COMPRA EXTERIOR', cats)).toBe('iof')
    expect(autoCategory('PADARIA ESTRELA', cats)).toBe('pad')
    expect(autoCategory('PETZ LOJA 12', cats)).toBe('pets')
  })
  it('não inventa quando não reconhece ou a categoria está arquivada', () => {
    expect(autoCategory('LOJA QUALQUER', cats)).toBeNull()
    expect(autoCategory('ANUIDADE CARTAO', cats)).toBeNull()
    expect(autoCategory('POSTO IPIRANGA', [])).toBeNull()
  })
})
