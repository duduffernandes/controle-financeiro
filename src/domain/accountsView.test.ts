import { describe, expect, it } from 'vitest'
import { checkAgainstBank, lastImportOf, perMonthCount, staleImportDays } from './accountsView'

describe('conferir saldo / fatura', () => {
  it('bate quando é igual', () => {
    expect(checkAgainstBank(425000, 425000)).toEqual({ ok: true })
  })
  it('diferença = banco − app (positivo: o banco tem mais)', () => {
    expect(checkAgainstBank(-32000, -30000)).toEqual({ ok: false, diffCents: 2000 })
    expect(checkAgainstBank(100000, 98000)).toEqual({ ok: false, diffCents: -2000 })
  })
})

const b = (id: string, at: string, rows: number, acc: string | null = 'a1', card: string | null = null) =>
  ({ id, account_id: acc, card_id: card, created_at: at, row_count: rows, period_end: null })

describe('última importação e aviso de 10 dias', () => {
  const batches = [b('1', '2026-12-01T12:00:00Z', 30), b('2', '2026-12-20T12:00:00Z', 42), b('3', '2026-12-25T12:00:00Z', 5, null, 'c1')]
  it('acha a mais recente da conta ou do cartão', () => {
    expect(lastImportOf(batches, { accountId: 'a1' })?.id).toBe('2')
    expect(lastImportOf(batches, { cardId: 'c1' })?.id).toBe('3')
    expect(lastImportOf(batches, { accountId: 'x' })).toBeNull()
  })
  it('avisa só depois de 10 dias', () => {
    expect(staleImportDays('2026-12-20T12:00:00Z', '2026-12-30')).toBeNull()
    expect(staleImportDays('2026-12-20T12:00:00Z', '2026-12-31')).toBe(11)
    expect(staleImportDays(null, '2026-12-31')).toBeNull()
  })
})

describe('lançamentos por mês', () => {
  const t = (date: string, accountId: string | null = 'a1', cardId: string | null = null) => ({ date, accountId, cardId })
  it('média dos 3 meses completos anteriores, só da origem pedida', () => {
    const txs = [
      ...Array.from({ length: 6 }, () => t('2026-09-10')), ...Array.from({ length: 3 }, () => t('2026-10-10')),
      ...Array.from({ length: 3 }, () => t('2026-11-10')), t('2026-12-05'), t('2026-11-01', 'a2'), t('2026-11-02', null, 'c1'),
    ]
    expect(perMonthCount(txs, { accountId: 'a1' }, '2026-12-31')).toBe(4)
    expect(perMonthCount(txs, { cardId: 'c1' }, '2026-12-31')).toBe(1)
  })
  it('sem meses com dados = null', () => {
    expect(perMonthCount([t('2026-12-05')], { accountId: 'a1' }, '2026-12-31')).toBeNull()
  })
})
