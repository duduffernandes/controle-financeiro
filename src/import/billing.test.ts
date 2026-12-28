import { describe, expect, it } from 'vitest'
import { billingDate, previousDue, yearForDayMonth } from './billing'

describe('datas da fatura', () => {
  it('ano da data dd/mm: nunca depois do vencimento', () => {
    expect(yearForDayMonth(8, 12, '2026-12-07')).toBe('2025-12-08')
    expect(yearForDayMonth(30, 11, '2026-12-07')).toBe('2026-11-30')
    expect(yearForDayMonth(7, 12, '2026-12-07')).toBe('2026-12-07')
    expect(yearForDayMonth(28, 12, '2027-01-06')).toBe('2026-12-28')
  })
  it('parcela de compra antiga vai para o mês anterior ao vencimento', () => {
    expect(billingDate('2025-12-08', { number: 11, total: 12 }, '2026-12-07')).toBe('2026-11-08')
    expect(billingDate('2026-08-31', { number: 5, total: 10 }, '2026-10-06')).toBe('2026-09-30')
  })
  it('primeira parcela e compra à vista mantêm a data', () => {
    expect(billingDate('2026-10-31', { number: 1, total: 4 }, '2026-12-06')).toBe('2026-10-31')
    expect(billingDate('2026-11-20', null, '2026-12-06')).toBe('2026-11-20')
  })
  it('vencimento anterior: mesmo dia no mês anterior', () => {
    expect(previousDue('2026-12-07')).toBe('2026-11-07')
    expect(previousDue('2026-03-31')).toBe('2026-02-28')
    expect(previousDue('2027-01-06')).toBe('2026-12-06')
  })
})
