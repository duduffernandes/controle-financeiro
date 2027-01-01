import { describe, expect, it } from 'vitest'
import { casaStats, commentSummary, openPastMonths } from './casa'
import { buildNotices } from './notices'

const e = (date: string, cents: number, categoryId: string | null = 'mercado') => ({ date, cents, categoryId })
const group = (id: string | null) => (id === 'padaria' ? 'mercado' : id)

describe('resumo da Casa', () => {
  it('mês fechado: total, média e máximo dos meses anteriores com dados', () => {
    const list = [e('2026-09-10', 300_00), e('2026-10-10', 100_00), e('2026-11-10', 200_00), e('2026-12-05', 260_00)]
    const s = casaStats(list, '2026-12', '2027-01-15', group)
    expect(s.total).toBe(260_00)
    expect(s.count).toBe(1)
    expect(s.average).toBe(200_00)
    expect(s.max).toBe(300_00)
    expect(s.pct).toBe(30)
  })
  it('mês em andamento compara até o mesmo dia', () => {
    const list = [e('2026-11-05', 100_00), e('2026-11-25', 900_00), e('2026-12-03', 150_00)]
    const s = casaStats(list, '2026-12', '2026-12-10', group)
    expect(s.average).toBe(100_00) // só o que caiu até o dia 10 de novembro
    expect(s.pct).toBe(50)
  })
  it('meses sem dados ficam fora da média; sem nenhum anterior não há média', () => {
    expect(casaStats([e('2026-12-01', 50_00)], '2026-12', '2026-12-20', group).average).toBeNull()
    const s = casaStats([e('2026-08-01', 100_00), e('2026-12-01', 100_00)], '2026-12', '2027-01-01', group, 6)
    expect(s.average).toBe(100_00)
  })
  it('segue o "Comparar com": média e máximo só dos N meses anteriores; gráfico com N + 1 meses', () => {
    const list = [e('2026-08-10', 900_00), e('2026-10-10', 100_00), e('2026-11-10', 200_00), e('2026-12-05', 260_00)]
    const s = casaStats(list, '2026-12', '2027-01-15', group, 3)
    expect(s.average).toBe(150_00) // set/out/nov: setembro sem dados fica fora; agosto fica fora da janela
    expect(s.max).toBe(200_00)
    expect(s.last6.map((m) => m.month)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12'])
    expect(casaStats(list, '2026-12', '2027-01-15', group, 1).last6.map((m) => m.month)).toEqual(['2026-11', '2026-12'])
  })
  it('por categoria soma a subcategoria no grupo e traz a média do grupo', () => {
    const list = [e('2026-11-02', 100_00), e('2026-12-02', 80_00), e('2026-12-03', 40_00, 'padaria'), e('2026-12-04', 30_00, 'pet')]
    const s = casaStats(list, '2026-12', '2027-01-01', group)
    expect(s.byCategory).toEqual([
      { categoryId: 'mercado', cents: 120_00, average: 100_00 },
      { categoryId: 'pet', cents: 30_00, average: null },
    ])
  })
  it('com N = 5: os 6 meses terminando no mês escolhido', () => {
    const s = casaStats([e('2026-12-01', 10_00), e('2026-07-01', 5_00), e('2026-06-01', 99_00)], '2026-12', '2027-01-01', group, 5)
    expect(s.last6.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
    expect(s.last6.map((m) => m.cents)).toEqual([5_00, 0, 0, 0, 0, 10_00])
  })
  it('estorno (negativo) desconta do total', () => {
    expect(casaStats([e('2026-12-01', 100_00), e('2026-12-02', -30_00)], '2026-12', '2027-01-01', group).total).toBe(70_00)
  })
})

describe('meses passados ainda abertos', () => {
  it('lista os meses anteriores ao atual com gasto e sem fechamento, do mais recente', () => {
    expect(openPastMonths(['2026-10', '2026-11', '2026-12', '2026-09'], ['2026-10'], '2026-12')).toEqual(['2026-11', '2026-09'])
  })
})

describe('comentários dos gastos da casa', () => {
  const c = (tx: string, kind: string, author: string, at: string) => ({ transaction_id: tx, kind, author_id: author, created_at: at })
  it('conta e diz se ainda está contestado, pela ordem do tempo', () => {
    const m = commentSummary([
      c('t1', 'resolved', 'edu', '2026-12-03T10:00:00Z'),
      c('t1', 'dispute', 'cami', '2026-12-02T10:00:00Z'),
      c('t2', 'comment', 'edu', '2026-12-01T10:00:00Z'),
      c('t2', 'dispute', 'cami', '2026-12-04T10:00:00Z'),
    ])
    expect(m.get('t1')).toEqual({ total: 2, disputed: false, disputedBy: null })
    expect(m.get('t2')).toEqual({ total: 2, disputed: true, disputedBy: 'cami' })
  })
})

describe('aviso de contestação', () => {
  it('vira aviso com link para a conversa', () => {
    const n = buildNotices({ upcoming: [], budgets: [], toReview: 0, closedInvoices: [], disputes: [{ transactionId: 't2', description: 'Mercado exemplo', by: 'Camila' }] })
    expect(n).toEqual([{ key: 'dispute:t2', type: 'dispute', tone: 'risk', title: 'Camila contestou: Mercado exemplo', href: '/casa?aba=lancamentos&gasto=t2' }])
  })
})
