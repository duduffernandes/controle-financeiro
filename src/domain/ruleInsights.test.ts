import { describe, expect, it } from 'vitest'
import { applyRules } from '../import/classify'
import { backupReminder, moveProblem, overlappingRules, ruleUses, suggestRules, unusedRules } from './ruleInsights'

const tx = (description: string, categoryId: string | null, scope: 'personal' | 'household' = 'personal', kind = 'expense') =>
  ({ description, categoryId, scope, kind })

describe('suggestRules', () => {
  it('sugere quando a mesma loja teve a mesma categoria 3 vezes e não há regra', () => {
    const txs = [tx('MERCADO EXEMPLO 01', 'merc'), tx('Mercado Exemplo', 'merc'), tx('MERCADO EXEMPLO', 'merc'), tx('POSTO X', 'comb')]
    expect(suggestRules(txs, [], new Set())).toEqual([{ pattern: 'mercado exemplo', categoryId: 'merc', scope: 'personal', count: 3 }])
  })
  it('não sugere com 2 vezes, nem quando as categorias variam, nem se já houver regra ou se foi ignorada', () => {
    const two = [tx('LOJA A', 'a'), tx('LOJA A', 'a')]
    expect(suggestRules(two, [], new Set())).toEqual([])
    const mixed = [tx('LOJA B', 'a'), tx('LOJA B', 'a'), tx('LOJA B', 'a'), tx('LOJA B', 'b'), tx('LOJA B', 'b')]
    expect(suggestRules(mixed, [], new Set())).toEqual([])
    const three = [tx('LOJA C', 'a'), tx('LOJA C', 'a'), tx('LOJA C', 'a')]
    expect(suggestRules(three, [{ pattern: 'loja', categoryId: 'x', scope: null }], new Set())).toEqual([])
    expect(suggestRules(three, [], new Set(['loja c']))).toEqual([])
  })
  it('ignora sem categoria, transferências; sugere Casa quando a maioria foi Casa; ordena pelo número de vezes', () => {
    const txs = [
      tx('PADARIA', 'pad', 'household'), tx('PADARIA', 'pad', 'household'), tx('PADARIA', 'pad'),
      tx('FARMACIA', 'far'), tx('FARMACIA', 'far'), tx('FARMACIA', 'far'), tx('FARMACIA', 'far'),
      tx('SEM CAT', null), tx('SEM CAT', null), tx('SEM CAT', null),
      tx('TRANSF', 'x', 'personal', 'transfer'), tx('TRANSF', 'x', 'personal', 'transfer'), tx('TRANSF', 'x', 'personal', 'transfer'),
    ]
    expect(suggestRules(txs, [], new Set()).map((s) => [s.pattern, s.scope, s.count])).toEqual([['farmacia', 'personal', 4], ['padaria', 'household', 3]])
  })
})

describe('overlappingRules', () => {
  it('acha a regra que está dentro de outra (o texto de uma começa com o da outra)', () => {
    const rules = [
      { id: '1', pattern: 'posto', category_id: 'comb' },
      { id: '2', pattern: 'posto exemplo loja', category_id: 'lanche' },
      { id: '3', pattern: 'postos', category_id: 'comb' },
      { id: '4', pattern: 'app', category_id: 't' },
      { id: '5', pattern: 'app de transporte', category_id: 't' },
    ]
    expect(overlappingRules(rules).map((o) => [o.short.id, o.long.id, o.sameCategory])).toEqual([['4', '5', true], ['1', '2', false]])
  })
})

describe('applyRules com regras sobrepostas', () => {
  it('vale a mais específica (a de texto mais longo), em qualquer ordem', () => {
    const a = { pattern: 'posto', categoryId: 'comb', scope: null }
    const b = { pattern: 'posto exemplo', categoryId: 'lanche', scope: null }
    expect(applyRules('POSTO EXEMPLO LOJA CENTRO', [a, b])?.categoryId).toBe('lanche')
    expect(applyRules('POSTO EXEMPLO LOJA CENTRO', [b, a])?.categoryId).toBe('lanche')
    expect(applyRules('POSTO OUTRO', [b, a])?.categoryId).toBe('comb')
  })
})

describe('unusedRules', () => {
  const r = (id: string, last: string | null, created: string) => ({ id, last_used_at: last, created_at: created })
  it('regra sem uso há 6 meses (ou nunca usada e criada há 6 meses) entra; as outras não', () => {
    const list = [
      r('velha', '2026-03-10T12:00:00Z', '2025-01-01T12:00:00Z'),
      r('recente', '2026-11-01T12:00:00Z', '2025-01-01T12:00:00Z'),
      r('nunca-antiga', null, '2026-02-01T12:00:00Z'),
      r('nunca-nova', null, '2026-11-20T12:00:00Z'),
      r('limite', '2026-06-30T12:00:00Z', '2025-01-01T12:00:00Z'),
    ]
    expect(unusedRules(list, '2026-12-31').map((x) => x.id)).toEqual(['nunca-antiga', 'velha'])
  })
})

describe('backupReminder', () => {
  it('avisa depois de 30 dias da última cópia, e quando nunca baixou', () => {
    expect(backupReminder('2026-12-02T15:00:00Z', '2026-12-31')).toBeNull()
    expect(backupReminder('2026-12-01T15:00:00Z', '2026-12-31')).toEqual({ days: 30 })
    expect(backupReminder(null, '2026-12-31')).toEqual({ days: null })
  })
})

describe('ruleUses', () => {
  it('conta quantas linhas cada regra pegou', () => {
    const rules = [{ pattern: 'posto', categoryId: 'c', scope: null }, { pattern: 'mercado', categoryId: 'm', scope: null }]
    expect(ruleUses(['POSTO A', 'POSTO B', 'MERCADO', 'OUTRA'], rules)).toEqual(new Map([['posto', 2], ['mercado', 1]]))
  })
})

describe('moveProblem', () => {
  const cats = [
    { id: 'ali', name: 'Alimentação', kind: 'expense', parent_id: null, archived: false },
    { id: 'merc', name: 'Mercado', kind: 'expense', parent_id: 'ali', archived: false },
    { id: 'casa', name: 'Moradia', kind: 'expense', parent_id: null, archived: false },
    { id: 'merc2', name: 'mercado', kind: 'expense', parent_id: 'casa', archived: false },
    { id: 'lazer', name: 'Lazer', kind: 'expense', parent_id: null, archived: false },
    { id: 'rec', name: 'Receitas', kind: 'income', parent_id: null, archived: false },
  ] as const
  it('pode mover para outro grupo do mesmo tipo sem nome repetido', () => {
    expect(moveProblem('merc', 'lazer', cats)).toBeNull()
  })
  it('bloqueia nome igual no destino, tipo diferente, o mesmo grupo e destino que não é grupo', () => {
    expect(moveProblem('merc', 'casa', cats)).toBe('Moradia já tem uma subcategoria “mercado”.')
    expect(moveProblem('merc', 'rec', cats)).toBe('Só dá para mover para um grupo do mesmo tipo (gasto ou receita).')
    expect(moveProblem('merc', 'ali', cats)).toBe('A subcategoria já está nesse grupo.')
    expect(moveProblem('merc', 'merc2', cats)).toBe('Escolha um grupo.')
  })
})
