import { describe, expect, it } from 'vitest'
import { keptSearch, createNavMemory } from './navMemory'

describe('memória das telas', () => {
  it('guarda aba e filtros, mas não o que abre janelas nem o mês', () => {
    expect(keptSearch('?aba=revisar&lote=abc&mes=2026-11&origem=conta')).toBe('?aba=revisar&origem=conta')
    expect(keptSearch('?editar=x&gasto=y&pix=1&de=z')).toBe('')
    expect(keptSearch('')).toBe('')
  })
  it('lembra por tela e esquece tudo ao sair', () => {
    const m = createNavMemory()
    m.remember('/lancamentos', '?aba=categorias')
    m.remember('/planejar', '?aba=metas&pix=1')
    expect(m.linkFor('/lancamentos')).toBe('/lancamentos?aba=categorias')
    expect(m.linkFor('/planejar')).toBe('/planejar?aba=metas')
    expect(m.linkFor('/casa')).toBe('/casa')
    m.set('filtros', { q: 'x' })
    expect(m.get('filtros')).toEqual({ q: 'x' })
    m.clear()
    expect(m.linkFor('/lancamentos')).toBe('/lancamentos')
    expect(m.get('filtros')).toBeUndefined()
  })
})
