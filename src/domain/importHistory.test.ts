import { describe, expect, it } from 'vitest'
import { batchBadges, lastImportText } from './importHistory'

const b = (p: Partial<Parameters<typeof batchBadges>[0]> = {}) => ({
  id: 'b1', card_id: null, account_id: 'a1', created_at: '2026-12-20T15:00:00Z', period_end: '2026-12-19',
  new_count: 0, existing_count: 0, changed_count: 0, doubt_count: 0, pending_count: 0, ...p,
})

describe('selos das importações anteriores', () => {
  it('novos, alterados e dúvida pendente', () => {
    expect(batchBadges(b({ new_count: 4, changed_count: 2, pending_count: 1 }))).toEqual([
      { tone: 'ok', text: '4 novos' }, { tone: 'warn', text: '2 alterados' }, { tone: 'warn', text: '1 dúvida pendente' },
    ])
  })
  it('nada novo mostra quantos já estavam no app', () => {
    expect(batchBadges(b({ existing_count: 41 }))).toEqual([{ tone: 'muted', text: '0 novos · 41 no app' }])
    expect(batchBadges(b({ new_count: 1 }))).toEqual([{ tone: 'ok', text: '1 novo' }])
  })
})

describe('última importação da origem', () => {
  it('texto com há quantos dias, novos e até quando', () => {
    expect(lastImportText(b({ new_count: 3 }), '2026-12-22')).toBe('Última importação: 20/12 (há 2 dias) · 3 novos · até 19/12')
    expect(lastImportText(b({ period_end: null, created_at: '2026-12-22T12:00:00Z' }), '2026-12-22')).toBe('Última importação: 22/12 (hoje) · 0 novos')
  })
})
