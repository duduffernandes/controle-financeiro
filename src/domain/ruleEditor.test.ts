import { describe, expect, it } from 'vitest'
import { ruleMatches, rulePattern } from './ruleEditor'

const t = (id: string, description: string, kind: string, categoryId: string | null) => ({ id, description, kind, categoryId })

describe('editor de regras', () => {
  it('o texto vira o padrão das regras: sem acento, minúsculas, até 3 palavras', () => {
    expect(rulePattern('  Farmácia São João Centro ')).toBe('farmacia sao joao')
    expect(rulePattern('123 *')).toBe('')
  })
  it('acha os lançamentos que a regra pega (igual ou começa com), só gasto, estorno e receita', () => {
    const txs = [
      t('1', 'FARMACIA SAO JOAO', 'expense', null),
      t('2', 'Farmacia Sao Joao Filial', 'refund', 'c1'),
      t('3', 'FARMACIA SAO JOAOZINHO', 'expense', null),
      t('4', 'FARMACIA SAO JOAO', 'transfer', null),
      t('5', 'POSTO FARMACIA SAO JOAO', 'expense', null),
    ]
    const r = ruleMatches('farmacia sao joao', 'c1', txs)
    expect(r.all.map((x) => x.id)).toEqual(['1', '2'])
    expect(r.toChange.map((x) => x.id)).toEqual(['1'])
  })
})
