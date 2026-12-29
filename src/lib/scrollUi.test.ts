import { describe, expect, it } from 'vitest'
import { activeSlide, barHidden, swipeOpen } from './scrollUi'

describe('barHidden (barra de baixo some ao rolar para baixo)', () => {
  it('perto do topo fica sempre visível', () => {
    expect(barHidden(0, 60, false)).toBe(false)
    expect(barHidden(300, 40, true)).toBe(false)
  })
  it('rolar para baixo esconde; para cima mostra', () => {
    expect(barHidden(200, 260, false)).toBe(true)
    expect(barHidden(400, 350, true)).toBe(false)
  })
  it('movimento pequeno mantém como está', () => {
    expect(barHidden(200, 203, false)).toBe(false)
    expect(barHidden(200, 197, true)).toBe(true)
  })
})

describe('activeSlide', () => {
  it('arredonda pela largura do slide e não passa dos limites', () => {
    expect(activeSlide(0, 350, 4)).toBe(0)
    expect(activeSlide(340, 350, 4)).toBe(1)
    expect(activeSlide(5000, 350, 4)).toBe(3)
    expect(activeSlide(-20, 350, 4)).toBe(0)
    expect(activeSlide(100, 0, 4)).toBe(0)
  })
})

describe('swipeOpen (deslizar o lançamento para o lado)', () => {
  it('abre só com um arrasto claro para a esquerda', () => {
    expect(swipeOpen(-30, false)).toBe(false)
    expect(swipeOpen(-80, false)).toBe(true)
    expect(swipeOpen(80, false)).toBe(false)
  })
  it('aberto fecha ao arrastar para a direita', () => {
    expect(swipeOpen(50, true)).toBe(false)
    expect(swipeOpen(10, true)).toBe(true)
  })
})
