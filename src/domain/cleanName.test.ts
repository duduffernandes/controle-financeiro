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
  it('palavras separadas por barra', () => {
    expect(cleanName('REMUNERACAO/SALARIO').name).toBe('Remuneração/Salário')
  })
  it('siglas curtas continuam em maiúsculas', () => {
    expect(cleanName('IOF COMPRA INTERNACIONAL').name).toBe('IOF Compra Internacional')
  })
  it('cidade e país grudados no fim do nome (fatura do cartão)', () => {
    expect(cleanName('Loja Exemplo Dos Presentescuritibabr')).toEqual({ name: 'Loja Exemplo Dos Presentes', city: 'Curitiba', changed: true })
    expect(cleanName('Cp *Farmaciaexemplosao Paulobra')).toMatchObject({ name: 'Farmaciaexemplo', city: 'São Paulo' })
    expect(cleanName('Posto Exemplobelo Horizontebra')).toMatchObject({ name: 'Posto Exemplo', city: 'Belo Horizonte' })
    expect(cleanName('LOJA EXEMPLOCAMPINASBR')).toMatchObject({ name: 'Loja Exemplo', city: 'Campinas' })
  })
  it('nome repetido some', () => {
    expect(cleanName('Marketplace*marketplaceosascobr')).toMatchObject({ name: 'Marketplace', city: 'Osasco' })
    expect(cleanName('Clube Exemplo Clube Barueri Bra')).toMatchObject({ name: 'Clube Exemplo', city: 'Barueri' })
  })
  it('sem o país no fim, a cidade no nome fica (pode ser parte do nome)', () => {
    expect(cleanName('Padaria Curitiba').name).toBe('Padaria Curitiba')
    expect(cleanName('Hospital Campinas Bra').name).toBe('Hospital')
  })
  it('nome escolhido pela pessoa (não gritado) não vira "Pix · …"', () => {
    expect(cleanName('PIX Transf Banco Investimentos')).toEqual({ name: 'PIX Transf Banco Investimentos', city: null, changed: false })
  })
})
