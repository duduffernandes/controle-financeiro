import { describe, expect, it } from 'vitest'
import { HOME_BLOCKS, HOME_SECTIONS, moveBlock, orderedBlocks, visibleSections } from './homeSections'

describe('seções do Início', () => {
  it('lista as 11 seções na ordem combinada', () => {
    expect(HOME_SECTIONS.map((s) => s.key)).toEqual(['saldo', 'previsto', 'faturas', 'resumo', 'media', 'custoMes', 'rosca', 'categorias', 'dias30', 'sugestao', 'meta'])
    expect(HOME_SECTIONS.find((s) => s.key === 'rosca')?.label).toBe('Pra onde foi o dinheiro')
  })
  it('esconde só o que a pessoa escolheu e ignora chaves desconhecidas', () => {
    const v = visibleSections(['rosca', 'xyz'])
    expect(v.has('rosca')).toBe(false)
    expect(v.size).toBe(10)
  })
  it('sem escolha, mostra tudo', () => {
    expect(visibleSections([]).size).toBe(11)
  })
})

describe('ordem do Início', () => {
  const defaults = HOME_BLOCKS.map((b) => b.key)
  it('padrão quando não há escolha', () => {
    expect(orderedBlocks([])).toEqual(defaults)
    expect(defaults).toEqual(['saldo', 'faturas', 'resumo', 'analise', 'dias30', 'meta', 'sugestao'])
  })
  it('respeita a escolha; desconhecidas somem; novas entram no fim na ordem padrão', () => {
    expect(orderedBlocks(['faturas', 'xyz', 'saldo'])).toEqual(['faturas', 'saldo', 'resumo', 'analise', 'dias30', 'meta', 'sugestao'])
    // "previsto" agora fica dentro do bloco do saldo: uma ordem antiga com ele continua valendo
    expect(orderedBlocks(['previsto', 'resumo'])).toEqual(['resumo', 'saldo', 'faturas', 'analise', 'dias30', 'meta', 'sugestao'])
    expect(orderedBlocks(['saldo', 'saldo', 'faturas'])).toEqual(['saldo', 'faturas', 'resumo', 'analise', 'dias30', 'meta', 'sugestao'])
  })
  it('sobe e desce uma posição; nas pontas não muda', () => {
    expect(moveBlock([], 'faturas', 1).slice(0, 3)).toEqual(['saldo', 'resumo', 'faturas'])
    expect(moveBlock([], 'faturas', -1).slice(0, 3)).toEqual(['faturas', 'saldo', 'resumo'])
    expect(moveBlock([], 'saldo', -1)).toEqual(defaults)
    expect(moveBlock([], 'sugestao', 1)).toEqual(defaults)
  })
})
