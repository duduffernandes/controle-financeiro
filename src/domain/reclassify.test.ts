import { describe, expect, it } from 'vitest'
import { cardFromDescription, reclassifyPatch, valueSummary } from './reclassify'

const gasto = { id: 't1', kind: 'expense' as const, account_id: 'contaA', card_id: null, amount_cents: 500000 }
const entrada = { id: 't2', kind: 'income' as const, account_id: 'contaA', card_id: null, amount_cents: 900000 }

describe('reclassificar no A revisar', () => {
  it('pagamento de fatura: vira card_payment do cartão escolhido, sem categoria, pessoal', () => {
    expect(reclassifyPatch(gasto, { to: 'card_payment', cardId: 'cartao1' })).toEqual({
      kind: 'card_payment', card_id: 'cartao1', category_id: null, scope: 'personal', needs_review: false,
      person_id: null, person_cents: null, invoice_due: null,
    })
  })
  it('lançamento do cartão ou entrada não vira pagamento de fatura', () => {
    expect(reclassifyPatch({ ...gasto, account_id: null, card_id: 'c' }, { to: 'card_payment', cardId: 'cartao1' })).toBeNull()
    expect(reclassifyPatch(entrada, { to: 'card_payment', cardId: 'cartao1' })).toBeNull()
  })
  it('transferência: saída fica na conta e vai para a outra; entrada vem da outra conta', () => {
    expect(reclassifyPatch(gasto, { to: 'transfer', accountId: 'contaB' })).toMatchObject({ kind: 'transfer', account_id: 'contaA', transfer_account_id: 'contaB', category_id: null })
    expect(reclassifyPatch(entrada, { to: 'transfer', accountId: 'contaB' })).toMatchObject({ kind: 'transfer', account_id: 'contaB', transfer_account_id: 'contaA' })
    expect(reclassifyPatch(gasto, { to: 'transfer', accountId: 'contaA' })).toBeNull()
  })
  it('acha o cartão pelos 4 últimos dígitos da descrição, só se for um só', () => {
    const cards = [{ id: 'c1', last4: '7199' }, { id: 'c2', last4: '1729' }, { id: 'c3', last4: null }]
    expect(cardFromDescription('PAGTO CARTAO EXEMPLO 3111-7199', cards)).toBe('c1')
    expect(cardFromDescription('PAGTO CARTAO EXEMPLO', cards)).toBeNull()
    expect(cardFromDescription('PAGTO 7199 E 1729', cards)).toBeNull()
  })
  it('resumo dos valores: menor, maior e média', () => {
    expect(valueSummary([150, 1000, 200])).toEqual({ min: 150, max: 1000, avg: 450 })
    expect(valueSummary([])).toBeNull()
  })
})
