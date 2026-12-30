import { describe, expect, it } from 'vitest'
import { topShares, topVariations } from './variations'
import type { Driver } from './average'

const d = (id: string, current: number, average: number): Driver => ({ categoryId: id, current, average, diff: current - average })

describe('topVariations (Categorias contra a média no Início)', () => {
  it('ordena pelo tamanho da variação em %, para cima ou para baixo, e pega 6', () => {
    const list = [d('a', 110, 100), d('b', 50, 100), d('c', 300, 100), d('d', 95, 100), d('e', 130, 100), d('f', 10, 100), d('g', 160, 100), d('h', 100, 100)]
    expect(topVariations(list, 6).map((x) => x.categoryId)).toEqual(['c', 'f', 'g', 'b', 'e', 'a'])
  })
  it('uma variação grande em valor mas pequena em % perde para uma pequena em valor e grande em %', () => {
    expect(topVariations([d('grande', 11000, 10000), d('pequena', 200, 100)], 1).map((x) => x.categoryId)).toEqual(['pequena'])
  })
  it('grupos sem média (novos) só completam a lista, do maior gasto para o menor', () => {
    expect(topVariations([d('novo1', 50, 0), d('x', 120, 100), d('novo2', 80, 0), d('zero', 0, 0)], 6).map((x) => x.categoryId)).toEqual(['x', 'novo2', 'novo1'])
  })
})

describe('topShares (Pra onde foi o dinheiro no Início)', () => {
  it('os 6 maiores gastos, sem os zerados', () => {
    const list = [1, 7, 3, 9, 0, 5, 2, 8].map((v, i) => d(String(i), v, 0))
    expect(topShares(list, 6).map((x) => x.current)).toEqual([9, 8, 7, 5, 3, 2])
  })
})
