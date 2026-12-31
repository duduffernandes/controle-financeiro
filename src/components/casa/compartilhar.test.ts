import { describe, expect, it } from 'vitest'
import { drawSummary } from './compartilhar'

function fakeCtx() {
  const texts: string[] = []
  const noop = () => {}
  const ctx = {
    texts,
    fillText: (t: string) => { texts.push(t) },
    measureText: (t: string) => ({ width: t.length * 8 }),
    fillRect: noop, beginPath: noop, roundRect: noop, fill: noop, moveTo: noop, lineTo: noop, stroke: noop, scale: noop,
    set font(_v: string) {}, set fillStyle(_v: string) {}, set strokeStyle(_v: string) {}, set lineWidth(_v: number) {},
    set textAlign(_v: string) {}, set textBaseline(_v: string) {},
  }
  return ctx
}

describe('drawSummary', () => {
  it('desenha só o título, cada gasto (data, nome, valor), o que sobrou e o total', () => {
    const ctx = fakeCtx()
    const size = drawSummary(ctx as unknown as CanvasRenderingContext2D, {
      title: 'Despesas de dezembro · Mãe Exemplo',
      items: [{ date: '2026-12-05', label: 'Farmácia', cents: 18640 }, { date: '2026-12-10', label: 'Plano de celular', cents: 4990 }],
      previous: 4000, total: 27630,
    }, 1)
    expect(ctx.texts).toEqual([
      'Despesas de dezembro · Mãe Exemplo',
      '05/12', 'Farmácia', 'R$ 186,40',
      '10/12', 'Plano de celular', 'R$ 49,90',
      'Sobrou de antes', 'R$ 40,00',
      'Total', 'R$ 276,30',
    ])
    expect(size.width).toBe(720)
    expect(size.height).toBeGreaterThan(200)
  })
  it('nome comprido é cortado com reticências', () => {
    const ctx = fakeCtx()
    drawSummary(ctx as unknown as CanvasRenderingContext2D, { title: 'T', items: [{ date: '2026-12-01', label: 'x'.repeat(120), cents: 100 }], previous: 0, total: 100 }, 1)
    const label = ctx.texts[2] ?? ''
    expect(label.endsWith('…')).toBe(true)
    expect(label.length).toBeLessThan(120)
    expect(ctx.texts).not.toContain('Sobrou de antes')
  })
})
