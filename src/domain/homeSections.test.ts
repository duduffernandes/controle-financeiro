import { describe, expect, it } from 'vitest'
import { HOME_SECTIONS, visibleSections } from './homeSections'

describe('seções do Início', () => {
  it('lista as 10 seções na ordem combinada', () => {
    expect(HOME_SECTIONS.map((s) => s.key)).toEqual(['saldo', 'previsto', 'faturas', 'resumo', 'media', 'custoMes', 'rosca', 'categorias', 'dias30', 'sugestao'])
    expect(HOME_SECTIONS.find((s) => s.key === 'rosca')?.label).toBe('Pra onde foi o dinheiro')
  })
  it('esconde só o que a pessoa escolheu e ignora chaves desconhecidas', () => {
    const v = visibleSections(['rosca', 'xyz'])
    expect(v.has('rosca')).toBe(false)
    expect(v.size).toBe(9)
  })
  it('sem escolha, mostra tudo', () => {
    expect(visibleSections([]).size).toBe(10)
  })
})
