import { describe, expect, it } from 'vitest'
import { ITAU_EXTRATO_LINHAS, ITAU_FATURA_LINHAS } from './fixtures'
import { isItauStatement, parseItauStatement } from './itauExtratoPdf'

describe('extrato da conta Itaú em PDF', () => {
  const r = parseItauStatement(ITAU_EXTRATO_LINHAS)
  it('lê o limite da conta (total contratado); sem a linha, fica vazio', () => {
    expect(r.accountLimitCents).toBeNull()
    expect(parseItauStatement([...ITAU_EXTRATO_LINHAS, '(+) LIMITE DA CONTA TOTAL 5.000,00', '(-) LIMITE DA CONTA UTILIZADO 0,00']).accountLimitCents).toBe(500000)
    expect(parseItauStatement([...ITAU_EXTRATO_LINHAS, 'LIMITE DA CONTA CONTRATADO R$ 4.000,00']).accountLimitCents).toBe(400000)
  })
  it('reconhece o extrato', () => {
    expect(isItauStatement(ITAU_EXTRATO_LINHAS)).toBe(true)
    expect(isItauStatement(ITAU_FATURA_LINHAS)).toBe(false)
  })
  it('pula as linhas de saldo e ordena do mais antigo ao mais novo, sem a data do Pix no nome', () => {
    expect(r.format).toBe('pdf')
    expect(r.statementType).toBe('bank')
    expect(r.rows.map((x) => [x.date, x.signedCents, x.description])).toEqual([
      ['2026-12-07', 100000, 'REMUNERACAO/SALARIO'],
      ['2026-12-07', -70005, 'FATURA CARTAO MASTER'],
      ['2026-12-23', 5, 'REND PAGO APLIC AUT MAIS'],
      ['2026-12-23', -1000, 'PIX QRS PADARIA X'],
      ['2026-12-28', 10000, 'PIX TRANSF FULANA'],
    ])
  })
  it('saldo final e conferência dos saldos do dia', () => {
    expect(r.ledgerBalance).toEqual({ cents: 139000, date: '2026-12-28' })
    expect(r.warnings).toEqual([])
    const bad = parseItauStatement(ITAU_EXTRATO_LINHAS.map((l) => l.replace('-10,00', '-11,00')))
    expect(bad.warnings).toEqual(['O saldo do dia 23/12/2026 não bate (no extrato R$ 1.290,00, somando os lançamentos R$ 1.289,00). Confira na revisão.'])
  })
})
