import { describe, expect, it } from 'vitest'
import { HOME_BLOCKS, HOME_SECTIONS, moveBlock, orderedBlocks, visibleSections } from './homeSections'

describe('seções do Início', () => {
  it('lista as 10 seções, agrupadas por painel', () => {
    expect(HOME_SECTIONS.map((s) => s.key)).toEqual(['saldo', 'previsto', 'resumo', 'media', 'custoMes', 'rosca', 'categorias', 'faturas', 'dias30', 'sugestao'])
    expect(HOME_SECTIONS.filter((s) => s.group === 'painel1').map((s) => s.key)).toEqual(['saldo', 'previsto', 'resumo'])
    expect(HOME_SECTIONS.filter((s) => s.group === 'painel2').map((s) => s.key)).toEqual(['media', 'custoMes', 'rosca', 'categorias'])
    expect(HOME_SECTIONS.find((s) => s.key === 'rosca')?.label).toBe('Pra onde foi o dinheiro')
  })
  it('a meta saiu do Início (fica em Planejar › Economizar)', () => {
    expect(HOME_SECTIONS.some((s) => (s.key as string) === 'meta')).toBe(false)
  })
  it('esconde só o que a pessoa escolheu e ignora chaves desconhecidas (inclusive a antiga "meta")', () => {
    const v = visibleSections(['rosca', 'xyz', 'meta'])
    expect(v.has('rosca')).toBe(false)
    expect(v.size).toBe(9)
  })
  it('sem escolha, mostra tudo', () => {
    expect(visibleSections([]).size).toBe(10)
  })
})

describe('ordem do Início', () => {
  const defaults = HOME_BLOCKS.map((b) => b.key)
  it('padrão quando não há escolha', () => {
    expect(orderedBlocks([])).toEqual(defaults)
    expect(defaults).toEqual(['saldo', 'faturas', 'analise', 'dias30', 'sugestao'])
  })
  it('respeita a escolha; desconhecidas e antigas somem; novas entram no fim na ordem padrão', () => {
    expect(orderedBlocks(['faturas', 'xyz', 'saldo'])).toEqual(['faturas', 'saldo', 'analise', 'dias30', 'sugestao'])
    // "resumo" agora é um slide do painel 1 e "meta" foi para Planejar: uma ordem antiga continua valendo
    expect(orderedBlocks(['meta', 'resumo', 'dias30'])).toEqual(['dias30', 'saldo', 'faturas', 'analise', 'sugestao'])
    expect(orderedBlocks(['saldo', 'saldo', 'faturas'])).toEqual(defaults)
  })
  it('sobe e desce uma posição; nas pontas não muda', () => {
    expect(moveBlock([], 'faturas', 1).slice(0, 3)).toEqual(['saldo', 'analise', 'faturas'])
    expect(moveBlock([], 'faturas', -1).slice(0, 3)).toEqual(['faturas', 'saldo', 'analise'])
    expect(moveBlock([], 'saldo', -1)).toEqual(defaults)
    expect(moveBlock([], 'sugestao', 1)).toEqual(defaults)
  })
})
