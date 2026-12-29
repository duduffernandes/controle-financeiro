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

describe('sugestão automática: lista ampliada (nomes como o banco escreve)', () => {
  const all: CatLite[] = [
    ...cats,
    c('compras', 'Compras', null), c('online', 'Compras online', 'compras'),
    c('rest', 'Restaurantes', 'ali'), c('lazer', 'Lazer e viagens', null), c('viag', 'Viagens', 'lazer'), c('bares', 'Bares', 'lazer'),
    c('hob', 'Hobbies', 'lazer'), c('mor', 'Moradia', null), c('tel', 'Internet e telefone', 'mor'), c('gas', 'Gás', 'mor'),
    c('imp', 'Impostos', null), c('outimp', 'Outros impostos', 'imp'), c('edu', 'Educação', null), c('esc', 'Escola', 'edu'),
    c('dig', 'Apps e serviços digitais', 'ass'), c('est', 'Estacionamento e pedágio', 'tra'),
    { id: 'sal', name: 'Salário', kind: 'income', parent_id: null, icon: 'briefcase', color: 'green', archived: false, sort_order: 10 },
    { id: 'rend', name: 'Rendimentos', kind: 'income', parent_id: null, icon: 'trendingUp', color: 'teal', archived: false, sort_order: 30 },
  ]
  it('compras online, restaurantes, viagens, jogos, telefone, gás, impostos, escola', () => {
    expect(autoCategory('AMAZON BR *A', all)).toBe('online')
    expect(autoCategory('MERCADOLIVRE*M', all)).toBe('online')
    expect(autoCategory('MP*MERCADOLIVR', all)).toBe('online')
    expect(autoCategory('SHOPEE *LOJA', all)).toBe('online')
    expect(autoCategory('OUTBACK EXEMPLO', all)).toBe('rest')
    expect(autoCategory('PIZZARIA EXEMPLO', all)).toBe('rest')
    expect(autoCategory('HOTEL EXEMPLO', all)).toBe('viag')
    expect(autoCategory('SMILES CLUB', all)).toBe('viag')
    expect(autoCategory('PAG*STEAMSAO PAULO', all)).toBe('hob')
    expect(autoCategory('PIX QRS TELEFONICA', all)).toBe('tel')
    expect(autoCategory('PIX QRS SUPERGASBRA', all)).toBe('gas')
    expect(autoCategory('PIX QRS RECEITA FED', all)).toBe('outimp')
    expect(autoCategory('PAG BOLETO ESCOLA EXEMPLO', all)).toBe('esc')
    expect(autoCategory('GOOGLE ONE', all)).toBe('dig')
    expect(autoCategory('BIG PARKING EXEMPLO', all)).toBe('est')
    expect(autoCategory('SORVETERIA EXEMPLO', all)).toBe('pad')
    expect(autoCategory('BAR DO EXEMPLO', all)).toBe('bares')
  })
  it('aplicação e investimento vão para Investimentos (rendimento continua receita)', () => {
    const inv = [...all, c('inv', 'Investimentos', null)]
    expect(autoCategory('APLICACAO CDB EXEMPLO', inv)).toBe('inv')
    expect(autoCategory('TESOURO DIRETO', inv)).toBe('inv')
    expect(autoCategory('INVEST FACIL', inv)).toBe('inv')
    expect(autoCategory('REND PAGO APLIC AUT MAIS', inv, 'income')).toBe('rend')
  })
  it('mercado continua mercado; receitas só com o tipo receita', () => {
    expect(autoCategory('SUPERMERCADO EXEMPLO', all)).toBe('merc')
    expect(autoCategory('REMUNERACAO/SALARIO', all, 'income')).toBe('sal')
    expect(autoCategory('REND PAGO APLIC AUT MAIS', all, 'income')).toBe('rend')
    expect(autoCategory('REMUNERACAO/SALARIO', all)).toBeNull()
    expect(autoCategory('AMAZON BR', all, 'income')).toBeNull()
  })
})
