import { describe, expect, it } from 'vitest'
import { installmentChains, sameMerchant } from './installmentChains'
import type { Tx } from './types'

let n = 0
const tx = (p: Partial<Tx>): Tx => ({
  id: `t${++n}`, ownerId: 'u', kind: 'expense', scope: 'personal', date: '2026-12-10', amountCents: 100,
  accountId: null, cardId: 'c', transferAccountId: null, direction: null, categoryId: null, description: 'x',
  installmentNumber: null, installmentTotal: null, outsideAverage: false, ...p,
})
const due = (t: Tx) => (t.invoiceDue ?? t.date).slice(0, 7)
const nums = (cs: ReturnType<typeof installmentChains>) => cs.map((c) => [...c.byNumber.keys()].sort((a, b) => a - b))

describe('mesma loja, escrita diferente no PDF e no Excel', () => {
  it('compara só o começo, sem maiúsculas, espaços e símbolos', () => {
    expect(sameMerchant('LOJA*EXEMPLOFIC', 'Loja*exemploficticia Cidade Bra')).toBe(true)
    expect(sameMerchant('HOTEL MAR AZUL', 'Hotel Mar Azul Praia Bra')).toBe(true)
    expect(sameMerchant('LOJA EXEMPLO', 'OUTRA LOJA')).toBe(false)
    expect(sameMerchant('AB', 'ABC')).toBe(false)
  })
})

describe('parcelamentos', () => {
  it('junta a parcela do PDF (nome curto) com a seguinte do Excel (nome inteiro)', () => {
    const cs = installmentChains([
      tx({ description: 'LOJA*EXEMPLOFIC', amountCents: 5000, installmentNumber: 3, installmentTotal: 10, invoiceDue: '2026-12-06' }),
      tx({ description: 'Loja*exemploficticia Cidade Bra', amountCents: 5000, installmentNumber: 4, installmentTotal: 10, invoiceDue: '2027-01-06' }),
    ], due)
    expect(nums(cs)).toEqual([[3, 4]])
    expect(cs[0]?.regularCents).toBe(5000)
    expect(cs[0]?.description).toBe('Loja*exemploficticia Cidade Bra')
  })

  it('a 1ª parcela pode ter alguns centavos a mais (sobra da divisão)', () => {
    const cs = installmentChains([
      tx({ description: 'CORTINA EXEMPLO', amountCents: 10002, installmentNumber: 1, installmentTotal: 3, invoiceDue: '2026-12-06' }),
      tx({ description: 'Cortina Exemplocidadebr', amountCents: 10000, installmentNumber: 2, installmentTotal: 3, invoiceDue: '2027-01-06' }),
    ], due)
    expect(nums(cs)).toEqual([[1, 2]])
    expect(cs[0]?.regularCents).toBe(10000)
  })

  it('não junta: valor diferente fora da 1ª, fatura que não é a seguinte, ou total de parcelas diferente', () => {
    const base = { description: 'LOJA EXEMPLO', installmentTotal: 10 }
    expect(installmentChains([
      tx({ ...base, amountCents: 5000, installmentNumber: 3, invoiceDue: '2026-12-06' }),
      tx({ ...base, amountCents: 5001, installmentNumber: 4, invoiceDue: '2027-01-06' }),
    ], due)).toHaveLength(2)
    expect(installmentChains([
      tx({ ...base, amountCents: 5000, installmentNumber: 3, invoiceDue: '2026-12-06' }),
      tx({ ...base, amountCents: 5000, installmentNumber: 4, invoiceDue: '2027-03-06' }),
    ], due)).toHaveLength(2)
    expect(installmentChains([
      tx({ ...base, amountCents: 5000, installmentNumber: 3, invoiceDue: '2026-12-06' }),
      tx({ ...base, amountCents: 5000, installmentNumber: 4, installmentTotal: 12, invoiceDue: '2027-01-06' }),
    ], due)).toHaveLength(2)
  })

  it('duas compras iguais no mesmo mês continuam duas', () => {
    const p = { description: 'LOJA EXEMPLO', amountCents: 5000, installmentTotal: 10 }
    const cs = installmentChains([
      tx({ ...p, installmentNumber: 3, invoiceDue: '2026-12-06' }), tx({ ...p, installmentNumber: 3, invoiceDue: '2026-12-06' }),
      tx({ ...p, installmentNumber: 4, invoiceDue: '2027-01-06' }), tx({ ...p, installmentNumber: 4, invoiceDue: '2027-01-06' }),
    ], due)
    expect(nums(cs)).toEqual([[3, 4], [3, 4]])
  })

  it('cartões diferentes nunca se juntam', () => {
    const p = { description: 'LOJA EXEMPLO', amountCents: 5000, installmentTotal: 10 }
    expect(installmentChains([
      tx({ ...p, installmentNumber: 3, invoiceDue: '2026-12-06' }),
      tx({ ...p, cardId: 'outro', installmentNumber: 4, invoiceDue: '2027-01-06' }),
    ], due)).toHaveLength(2)
  })
})
