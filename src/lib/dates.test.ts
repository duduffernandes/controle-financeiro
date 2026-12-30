import { describe, expect, it } from 'vitest'
import { daysInMonth, formatDateBR, isIsoDate, parseDateBR, todayInSaoPaulo, greetingInSaoPaulo, longDateBR } from './dates'

describe('datas', () => {
  it('formata dd/mm/aaaa', () => expect(formatDateBR('2026-02-03')).toBe('03/02/2026'))

  it('fevereiro e ano bissexto', () => {
    expect(daysInMonth(2026, 2)).toBe(28)
    expect(daysInMonth(2028, 2)).toBe(29)
    expect(isIsoDate('2026-02-29')).toBe(false)
    expect(isIsoDate('2028-02-29')).toBe(true)
  })

  it('dia 31', () => {
    expect(isIsoDate('2026-04-31')).toBe(false)
    expect(isIsoDate('2026-12-31')).toBe(true)
  })

  it('lê dd/mm/aaaa', () => {
    expect(parseDateBR('31/12/2026')).toBe('2026-12-31')
    expect(parseDateBR('31/11/2026')).toBeNull()
  })

  it('hoje em São Paulo na virada de ano (UTC já é dia 1º)', () => {
    // 01/01/2027 02:00 UTC = 31/12/2026 23:00 em São Paulo (UTC-3)
    expect(todayInSaoPaulo(new Date('2027-01-01T02:00:00Z'))).toBe('2026-12-31')
  })
})

describe('saudação pelo horário de São Paulo', () => {
  it('bom dia, boa tarde e boa noite', () => {
    expect(greetingInSaoPaulo(new Date('2026-12-28T11:00:00Z'))).toBe('Bom dia') // 8h
    expect(greetingInSaoPaulo(new Date('2026-12-28T15:00:00Z'))).toBe('Boa tarde') // 12h
    expect(greetingInSaoPaulo(new Date('2026-12-28T21:30:00Z'))).toBe('Boa noite') // 18h30
    expect(greetingInSaoPaulo(new Date('2026-12-28T06:00:00Z'))).toBe('Boa noite') // 3h
  })
})

describe('data por extenso', () => {
  it('dia da semana, dia, mês e ano', () => {
    expect(longDateBR('2026-12-29')).toBe('terça-feira, 29 de dezembro de 2026')
    expect(longDateBR('2027-01-01')).toBe('sexta-feira, 1 de janeiro de 2027')
  })
})
