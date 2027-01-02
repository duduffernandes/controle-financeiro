import { describe, expect, it } from 'vitest'
import { DEFAULT_IMPORT_SETTINGS, parseImportSettings, valueTolerance } from './importSettings'
import { displayName } from './cleanName'

describe('preferências da importação', () => {
  it('vazio ou inválido = padrão', () => {
    expect(parseImportSettings({})).toEqual({ valuePct: 5, valueCents: 200, refundDays: 90, manualMonths: 2 })
    expect(parseImportSettings(null)).toEqual(DEFAULT_IMPORT_SETTINGS)
    expect(parseImportSettings('x')).toEqual(DEFAULT_IMPORT_SETTINGS)
  })
  it('fora da faixa volta ao padrão só naquele campo', () => {
    expect(parseImportSettings({ valuePct: 50, manualMonths: 3 })).toEqual({ ...DEFAULT_IMPORT_SETTINGS, manualMonths: 3 })
    expect(parseImportSettings({ refundDays: 3, valueCents: 2001 })).toEqual(DEFAULT_IMPORT_SETTINGS)
    expect(parseImportSettings({ refundDays: 180.5 })).toEqual(DEFAULT_IMPORT_SETTINGS)
  })
  it('limite do "valor mudou" = o maior entre % e R$', () => {
    expect(valueTolerance(3990, DEFAULT_IMPORT_SETTINGS)).toBe(200)
    expect(valueTolerance(100000, DEFAULT_IMPORT_SETTINGS)).toBe(5000)
    expect(valueTolerance(-100000, DEFAULT_IMPORT_SETTINGS)).toBe(5000)
  })
})

describe('nome todo em minúsculo segue o padrão do app', () => {
  it('arruma o todo minúsculo e deixa o resto como a pessoa escreveu', () => {
    expect(displayName('academia do bairro')).toBe('Academia do Bairro')
    expect(displayName('Academia do bairro')).toBe('Academia do bairro')
    expect(displayName('uber')).toBe('Uber')
  })
})
