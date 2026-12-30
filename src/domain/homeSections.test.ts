import { describe, expect, it } from 'vitest'
import { HOME_BLOCKS, moveBlock, orderedBlocks, visibleSections } from './homeSections'

describe('linhas do Início', () => {
  it('cinco linhas, na ordem aprovada', () => {
    expect(HOME_BLOCKS.map((b) => [b.key, b.label])).toEqual([
      ['contas', 'Detalhes das contas'], ['faturas', 'Faturas dos cartões'], ['analise', 'Análise rápida'],
      ['planejamento', 'Planejamento'], ['sugestoes', 'Sugestões'],
    ])
  })
  it('esconde só a linha escolhida; sem escolha, mostra tudo', () => {
    expect(visibleSections([]).size).toBe(5)
    const v = visibleSections(['faturas', 'xyz'])
    expect(v.has('faturas')).toBe(false)
    expect(v.size).toBe(4)
  })
  it('escolhas antigas: a linha some só se todas as caixas antigas dela estavam escondidas', () => {
    expect(visibleSections(['saldo', 'previsto']).has('contas')).toBe(true)
    expect(visibleSections(['saldo', 'previsto', 'resumo']).has('contas')).toBe(false)
    expect(visibleSections(['media', 'custoMes', 'rosca', 'categorias']).has('analise')).toBe(false)
    expect(visibleSections(['dias30']).has('planejamento')).toBe(false)
    expect(visibleSections(['sugestao']).has('sugestoes')).toBe(false)
  })
})

describe('ordem do Início', () => {
  const defaults = HOME_BLOCKS.map((b) => b.key)
  it('sem escolha, a ordem padrão; desconhecidas e repetidas saem', () => {
    expect(orderedBlocks([])).toEqual(defaults)
    expect(orderedBlocks(['faturas', 'xyz', 'faturas', 'contas'])).toEqual(['faturas', 'contas', 'analise', 'planejamento', 'sugestoes'])
  })
  it('ordem antiga vira a nova (saldo → contas, dias30 → planejamento, sugestao → sugestoes)', () => {
    expect(orderedBlocks(['dias30', 'sugestao', 'saldo'])).toEqual(['planejamento', 'sugestoes', 'contas', 'faturas', 'analise'])
  })
  it('sobe e desce uma posição, sem passar das pontas', () => {
    expect(moveBlock([], 'faturas', 1).slice(0, 3)).toEqual(['contas', 'analise', 'faturas'])
    expect(moveBlock([], 'faturas', -1).slice(0, 3)).toEqual(['faturas', 'contas', 'analise'])
    expect(moveBlock([], 'contas', -1)).toEqual(defaults)
    expect(moveBlock([], 'sugestoes', 1)).toEqual(defaults)
  })
})
