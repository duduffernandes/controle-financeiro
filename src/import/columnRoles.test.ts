import { describe, expect, it } from 'vitest'
import type { CsvTemplate } from './csv'
import { missingRoles, roleOf, setRole } from './columnRoles'

const base: CsvTemplate = {
  name: '', delimiter: ';', skipRows: 1, dateColumn: 0, dateFormat: 'auto', descriptionColumns: [1],
  amountMode: 'single', amountColumn: 2, debitColumn: 2, creditColumn: 3, invert: false,
}

describe('papel de cada coluna do CSV', () => {
  it('lê o papel de cada coluna do modelo', () => {
    expect([0, 1, 2, 3].map((i) => roleOf(base, i))).toEqual(['date', 'description', 'amount', 'skip'])
    const split = { ...base, amountMode: 'split' as const }
    expect([0, 1, 2, 3].map((i) => roleOf(split, i))).toEqual(['date', 'description', 'debit', 'credit'])
  })

  it('Data numa coluna nova tira a Data da coluna antiga', () => {
    const t = setRole(base, 3, 'date')
    expect(t.dateColumn).toBe(3)
    expect(roleOf(t, 0)).toBe('skip')
  })

  it('pôr Data onde estava o Valor deixa o Valor faltando', () => {
    const t = setRole(base, 2, 'date')
    expect(t.dateColumn).toBe(2)
    expect(roleOf(t, 2)).toBe('date')
    expect(missingRoles(t)).toEqual(['Valor'])
  })

  it('descrição pode juntar várias colunas, em ordem', () => {
    const t = setRole(setRole(base, 3, 'description'), 0, 'skip')
    expect(t.descriptionColumns).toEqual([1, 3])
    expect(missingRoles(t)).toEqual(['Data'])
  })

  it('Não importar tira a coluna da descrição', () => {
    const t = setRole(base, 1, 'skip')
    expect(t.descriptionColumns).toEqual([])
    expect(missingRoles(t)).toEqual(['Descrição'])
  })

  it('débito e crédito separados: falta um', () => {
    const split = { ...base, amountMode: 'split' as const }
    const t = setRole(split, 3, 'debit')
    expect(t.debitColumn).toBe(3)
    expect(missingRoles(t)).toEqual(['Crédito (entrada)'])
  })
})
