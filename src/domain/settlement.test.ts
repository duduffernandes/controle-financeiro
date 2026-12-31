import { describe, expect, it } from 'vitest'
import { acertoShare, monthSummary, myHouseholdShare, pendingBalance, settle, whoOwes, type SharedExpense } from './settlement'

const E = 'eduardo'
const C = 'camila'

/** EXEMPLO MANUAL mostrado ao usuário (março de 2026). */
const marco: SharedExpense[] = [
  { date: '2026-03-05', paidBy: E, cents: 40001 }, // Mercado R$ 400,01
  { date: '2026-03-10', paidBy: E, cents: 20000 }, // Luz R$ 200,00
  { date: '2026-03-12', paidBy: E, cents: -5000 }, // Estorno do mercado −R$ 50,00
  { date: '2026-03-15', paidBy: C, cents: 12000 }, // Farmácia R$ 120,00
  { date: '2026-03-20', paidBy: C, cents: 10000 }, // Internet R$ 100,00
]

describe('acerto 50/50', () => {
  it('exemplo manual: Camila deve R$ 165,00 ao Eduardo', () => {
    const s = monthSummary(marco, '2026-03', E, C)
    expect(s).toEqual({ paidA: 55001, paidB: 22000, total: 77001, owed: 16500 })
    // (550,01 − 220,00) ÷ 2 = 165,005 → R$ 165,00; o centavo fica com quem pagou mais
    expect(myHouseholdShare(55001, 22000)).toBe(38501) // Eduardo: R$ 385,01
    expect(myHouseholdShare(22000, 55001)).toBe(38500) // Camila:  R$ 385,00
    expect(myHouseholdShare(55001, 22000) + myHouseholdShare(22000, 55001)).toBe(77001)
    expect(whoOwes(s.owed, E, C, C)).toEqual({ debtor: C, creditor: E, cents: 16500, meOwes: true })
  })

  it('centavo ímpar é consistente nos dois sentidos', () => {
    expect(settle(10001, 0)).toBe(5000)
    expect(settle(0, 10001)).toBe(-5000)
    expect(settle(1, 0)).toBe(0)
    expect(myHouseholdShare(1, 0)).toBe(1)
    expect(myHouseholdShare(0, 1)).toBe(0)
  })

  it('ninguém deve nada', () => {
    expect(whoOwes(0, E, C, E)).toBeNull()
    expect(settle(5000, 5000)).toBe(0)
  })

  it('Pix parcial, mês fechado e ajuste depois do fechamento', () => {
    const closed = [{ month: '2026-03', paid: { [E]: 55001, [C]: 22000 } }]
    // Depois de fechar março, Camila lança mais R$ 30,00 em março
    const later = [...marco, { date: '2026-03-28', paidBy: C, cents: 3000 }]
    const abril: SharedExpense[] = [{ date: '2026-04-02', paidBy: C, cents: 8000 }]
    const pix = [{ fromId: C, toId: E, cents: 10000 }] // Camila pagou R$ 100,00 por Pix
    const p = pendingBalance([...later, ...abril], pix, closed, E, C)
    expect(p.closed).toBe(16500) // foto de março
    expect(p.adjustments).toBe(-1500) // (550,01 − 250,00)/2 = 150,00 → −15,00 de ajuste
    expect(p.open).toBe(-4000) // abril: Eduardo deve 40,00
    expect(p.pix).toBe(-10000)
    expect(p.total).toBe(1000) // Camila ainda deve R$ 10,00
  })

  it('Pix no sentido contrário aumenta a dívida de quem recebeu', () => {
    const p = pendingBalance([], [{ fromId: E, toId: C, cents: 500 }], [], E, C)
    expect(p.total).toBe(500)
  })
})

describe('resumo do acerto para compartilhar', () => {
  it('quem pagou quanto, metade de cada um e quem passa Pix a quem', () => {
    const r = acertoShare('dezembro', 'Pessoa A', 'Pessoa B', { paidA: 30000, paidB: 10001, total: 40001, owed: settle(30000, 10001) })
    expect(r.items).toEqual([{ date: '', label: 'Pessoa A pagou', cents: 30000 }, { date: '', label: 'Pessoa B pagou', cents: 10001 }])
    expect(r.title).toBe('Acerto da casa · dezembro')
    expect(r.totalLabel).toBe('Pessoa B → Pessoa A')
    expect(r.total).toBe(9999)
    expect(r.text).toBe('Acerto da casa · dezembro\nPessoa A pagou — R$ 300,00\nPessoa B pagou — R$ 100,01\nTotal da casa — R$ 400,01\nPessoa B passa R$ 99,99 para Pessoa A')
  })
  it('mês empatado', () => {
    const r = acertoShare('novembro', 'A', 'B', { paidA: 100, paidB: 100, total: 200, owed: 0 })
    expect(r.text.endsWith('Ninguém deve nada')).toBe(true)
    expect(r.totalLabel).toBe('Ninguém deve')
  })
})
