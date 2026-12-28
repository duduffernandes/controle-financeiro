import { describe, expect, it } from 'vitest'
import { indicatorFor } from './indicators'
import { verdictOf } from './dashboard'

describe('indicatorFor', () => {
  const above = verdictOf(120, 100, 1)
  const below = verdictOf(80, 100, 1)
  const within = verdictOf(103, 100, 1)
  it('gasto subir é ruim e cair é bom', () => {
    expect(indicatorFor(above, 'down')).toBe('up_bad')
    expect(indicatorFor(below, 'down')).toBe('down_good')
  })
  it('saldo subir é bom e cair é ruim', () => {
    expect(indicatorFor(above, 'up')).toBe('up_good')
    expect(indicatorFor(below, 'up')).toBe('down_bad')
  })
  it('dentro da média é igual; sem média não há indicador', () => {
    expect(indicatorFor(within, 'up')).toBe('equal')
    expect(indicatorFor(verdictOf(50, null, 0), 'down')).toBeNull()
  })
})
