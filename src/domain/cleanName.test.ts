import { describe, expect, it } from 'vitest'
import { cleanName } from './cleanName'

describe('cleanName', () => {
  it('tira o código do começo e arruma as maiúsculas', () => {
    expect(cleanName('CP *FARMACIA EXEMPLO')).toEqual({ name: 'Farmácia Exemplo', city: null, changed: true })
  })
  it('cidade separada por espaços largos e o país no fim', () => {
    expect(cleanName('LOJA DOS PRESENTES     CIDADE EXEMPLO BRA')).toEqual({ name: 'Loja dos Presentes', city: 'Cidade Exemplo', changed: true })
  })
  it('Pix com o nome da pessoa', () => {
    expect(cleanName('PIX QRS FULANO PERE')).toEqual({ name: 'Pix · Fulano Pere', city: null, changed: true })
    expect(cleanName('PIX TRANSF FULANO S')).toEqual({ name: 'Pix · Fulano S', city: null, changed: true })
  })
  it('asterisco no meio vira espaço', () => {
    expect(cleanName('LOJA*EXEMPLO').name).toBe('Loja Exemplo')
  })
  it('nome já escrito pela pessoa fica igual', () => {
    expect(cleanName('Mercado do Bairro')).toEqual({ name: 'Mercado do Bairro', city: null, changed: false })
  })
  it('siglas curtas continuam em maiúsculas', () => {
    expect(cleanName('IOF COMPRA INTERNACIONAL').name).toBe('IOF Compra Internacional')
  })
})
