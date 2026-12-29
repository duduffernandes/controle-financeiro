import { describe, expect, it } from 'vitest'
import { ITAU_FATURA_LINHAS } from './fixtures'
import { isItauInvoice, parseItauPdf } from './itauPdf'
import { toLines } from './pdfText'

describe('PDF: linhas em duas colunas', () => {
  it('lê a coluna da esquerda inteira antes da direita, separando no "DATA" da direita', () => {
    const page = { width: 600, items: [
      { x: 130, y: 700, str: 'DATA' }, { x: 350, y: 700, str: 'DATA' },
      { x: 130, y: 680, str: '01/11 A' }, { x: 310, y: 680, str: '1,00' },
      { x: 350, y: 680, str: '02/11 B' }, { x: 530, y: 680, str: '2,00' },
      { x: 130, y: 660, str: '03/11 C' }, { x: 310, y: 661, str: '3,00' },
    ] }
    expect(toLines([page], 2)).toEqual(['DATA', '01/11 A 1,00', '03/11 C 3,00', 'DATA', '02/11 B 2,00'])
  })
})

describe('fatura Itaú em PDF', () => {
  const r = parseItauPdf(ITAU_FATURA_LINHAS)
  it('reconhece a fatura', () => {
    expect(isItauInvoice(ITAU_FATURA_LINHAS)).toBe(true)
    expect(isItauInvoice(['extrato conta corrente'])).toBe(false)
  })
  it('final, vencimento, total e soma', () => {
    expect(r.format).toBe('pdf')
    expect(r.statementType).toBe('card')
    expect(r.card).toEqual({ last4: '1234', due: '2026-12-07', statedTotalCents: 105540, sumCents: 105540, creditLimitCents: null })
    expect(r.warnings).toEqual([])
  })
  it('lê o limite total de crédito (sem confundir com o limite do crediário)', () => {
    const lines = [...ITAU_FATURA_LINHAS, 'Limite total de crédito:', 'R$ 12.345,67', 'Limites de crédito Valor em R$',
      'Limite total de crédito 12.345,67', 'Limite disponível 9.000,00', 'Limite total utilizado 3.345,67', 'Limite de crédito 1.000,00']
    expect(parseItauPdf(lines).card?.creditLimitCents).toBe(1234567)
    expect(parseItauPdf([...ITAU_FATURA_LINHAS, 'Limite total de crédito:', 'R$ 800,00']).card?.creditLimitCents).toBe(80000)
  })
  it('compras viram saídas, com parcela e data de cobrança; próximas faturas ficam de fora', () => {
    const d = r.rows.map((x) => [x.date, x.signedCents, x.description, x.installment ?? null, x.invoiceDue])
    expect(d).toEqual([
      ['2026-11-09', 200000, 'PAGAMENTO DEB AUTOMATIC', null, '2026-11-07'],
      ['2026-11-08', -10000, 'CURSO EXEMPLO', { number: 11, total: 12 }, '2026-12-07'],
      ['2026-10-31', -20040, 'LOJA EXEMPLO', { number: 1, total: 4 }, '2026-12-07'],
      ['2026-11-20', -80000, 'MERCADO FICTICIO', null, '2026-12-07'],
      ['2026-11-21', 4500, 'ESTORNO LOJA', null, '2026-12-07'],
    ])
  })
  it('linha com data e sem valor aparece como ilegível', () => {
    expect(r.unreadable.map((u) => u.raw)).toEqual(['22/11 PADARIA SEM VALOR'])
  })
  it('avisa quando a soma não bate com o total', () => {
    const other = parseItauPdf(ITAU_FATURA_LINHAS.map((l) => l.replace('800,00', '700,00')))
    expect(other.warnings).toEqual(['A soma das compras (R$ 955,40) não bate com o total da fatura (R$ 1.055,40). Confira na revisão.'])
  })
})
