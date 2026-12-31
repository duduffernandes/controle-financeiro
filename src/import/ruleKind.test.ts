import { describe, expect, it } from 'vitest'
import { kindWithRule } from './classify'

const row = (cents: number) => ({ date: '2026-12-01', description: 'PIX TRANSF FULANO', signedCents: cents })

describe('kindWithRule: a regra também lembra o tipo (ideia 7)', () => {
  it('sem tipo na regra, fica o tipo sugerido', () => {
    expect(kindWithRule('expense', { kind: null }, row(-100), 'account')).toBe('expense')
    expect(kindWithRule('expense', null, row(-100), 'account')).toBe('expense')
  })
  it('na conta, usa o tipo da regra quando combina com o sentido do dinheiro', () => {
    expect(kindWithRule('expense', { kind: 'transfer' }, row(-100), 'account')).toBe('transfer')
    expect(kindWithRule('income', { kind: 'transfer' }, row(100), 'account')).toBe('transfer')
    expect(kindWithRule('expense', { kind: 'card_payment' }, row(-100), 'account')).toBe('card_payment')
  })
  it('não troca saída por entrada (nem o contrário)', () => {
    expect(kindWithRule('income', { kind: 'expense' }, row(100), 'account')).toBe('income')
    expect(kindWithRule('expense', { kind: 'income' }, row(-100), 'account')).toBe('expense')
    expect(kindWithRule('income', { kind: 'card_payment' }, row(100), 'account')).toBe('income')
  })
  it('no cartão e nas linhas ignoradas, não muda nada', () => {
    expect(kindWithRule('expense', { kind: 'transfer' }, row(-100), 'card')).toBe('expense')
    expect(kindWithRule('ignore', { kind: 'expense' }, row(-100), 'account')).toBe('ignore')
  })
})
