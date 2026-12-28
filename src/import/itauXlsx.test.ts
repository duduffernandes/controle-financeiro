import { describe, expect, it } from 'vitest'
import { fakeXlsx, ITAU_XLSX_ROWS } from './fixtures'
import { isItauXlsx, parseItauXlsx } from './itauXlsx'
import { readXlsx } from './xlsx'

describe('Excel (.xlsx)', () => {
  it('lê textos, números e células vazias da primeira planilha', () => {
    const grid = readXlsx(fakeXlsx([['a & b', null, 3.5], [null, 'x']]))
    expect(grid).toEqual([['a & b', null, 3.5], [null, 'x']])
  })
})

describe('fatura aberta do Itaú em Excel', () => {
  const grid = readXlsx(fakeXlsx(ITAU_XLSX_ROWS))
  const r = parseItauXlsx(grid)
  it('reconhece a planilha do Itaú', () => {
    expect(isItauXlsx(grid)).toBe(true)
    expect(isItauXlsx([['qualquer coisa']])).toBe(false)
  })
  it('final, vencimento e total parcial', () => {
    expect(r.format).toBe('xlsx')
    expect(r.statementType).toBe('card')
    expect(r.card).toEqual({ last4: '1234', due: '2027-01-06', statedTotalCents: 40960, sumCents: 40960 })
    expect(r.warnings).toEqual([])
  })
  it('linhas com sinal do app, parcela com data de cobrança e pagamento da fatura anterior', () => {
    expect(r.rows.map((x) => [x.date, x.signedCents, x.description, x.installment ?? null, x.invoiceDue])).toEqual([
      ['2026-12-07', 100000, 'Pagamento Debito Automatico', null, '2026-12-06'],
      ['2026-12-23', -30025, 'Mercado Ficticiocidadebr', null, '2027-01-06'],
      ['2026-12-11', -8820, 'Loja & Cia Exemplo', { number: 5, total: 12 }, '2027-01-06'],
      ['2026-12-24', 1000, 'Estorno Exemplo', null, '2027-01-06'],
      ['2026-12-25', -3115, 'Padaria Exemplo', null, '2027-01-06'],
    ])
  })
  it('avisa quando a soma não bate com o valor parcial', () => {
    const rows = ITAU_XLSX_ROWS.map((row) => row.map((v) => (v === 31.15 ? 30 : v)))
    expect(parseItauXlsx(readXlsx(fakeXlsx(rows))).warnings).toEqual(['A soma das compras (R$ 408,45) não bate com o total da fatura (R$ 409,60). Confira na revisão.'])
  })
})
