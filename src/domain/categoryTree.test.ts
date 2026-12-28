import { describe, expect, it } from 'vitest'
import { budgetKeys, buildTree, groupIdOf, labelOf, rollupDrivers, type CatLite } from './categoryTree'
import type { Driver } from './average'

const need = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('faltou'); return v }

const cat = (id: string, name: string, parent_id: string | null = null, extra: Partial<CatLite> = {}): CatLite =>
  ({ id, name, kind: 'expense', parent_id, icon: 'dots', color: 'slate', archived: false, sort_order: 100, ...extra })

const cats: CatLite[] = [
  cat('mor', 'Moradia', null, { sort_order: 10, icon: 'house' }),
  cat('ali', 'Alimentação', null, { sort_order: 20, icon: 'utensils' }),
  cat('rest', 'Restaurantes', 'ali'),
  cat('merc', 'Mercado', 'ali'),
]
const d = (categoryId: string | null, current: number, average: number): Driver => ({ categoryId, current, average, diff: current - average })

describe('árvore de categorias', () => {
  it('monta grupos por ordem e filhas por nome', () => {
    const t = buildTree(cats)
    expect(t.map((g) => g.name)).toEqual(['Moradia', 'Alimentação'])
    expect(need(t[1]).children.map((c) => c.name)).toEqual(['Mercado', 'Restaurantes'])
  })
  it('nome com o grupo', () => {
    expect(labelOf(cats, 'merc')).toBe('Alimentação › Mercado')
    expect(labelOf(cats, 'ali')).toBe('Alimentação')
    expect(labelOf(cats, null)).toBe('Sem categoria')
    expect(groupIdOf(cats, 'rest')).toBe('ali')
    expect(groupIdOf(cats, 'mor')).toBe('mor')
    expect(groupIdOf(cats, null)).toBeNull()
  })
  it('soma por grupo e abre as filhas com a linha (geral)', () => {
    const drivers = [d('merc', 100, 80), d('rest', 50, 70), d('ali', 30, 0), d('mor', 10, 10), d(null, 5, 5)]
    const groups = rollupDrivers(drivers, cats, null)
    expect(groups[0]).toEqual({ categoryId: 'ali', current: 180, average: 150, diff: 30 })
    expect(groups.map((g) => g.categoryId)).toEqual(['ali', 'mor', null])
    const inside = rollupDrivers(drivers, cats, 'ali')
    expect(inside.map((g) => [g.categoryId, g.current, g.average])).toEqual([['merc', 100, 80], ['rest', 50, 70], ['ali', 30, 0]])
    expect(labelOf(cats, 'ali', 'ali')).toBe('Alimentação (geral)')
  })
})

describe('orçamento por grupo', () => {
  it('o gasto numa subcategoria conta para ela e para o grupo', () => {
    expect(budgetKeys(cats, 'merc')).toEqual(['merc', 'ali'])
    expect(budgetKeys(cats, 'ali')).toEqual(['ali'])
    expect(budgetKeys(cats, null)).toEqual(['none'])
  })
})
