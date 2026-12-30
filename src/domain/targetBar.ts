import type { Cents } from '../lib/money'

export interface TargetBar {
  /** Largura do preenchimento e posição do alvo, em % da barra */
  fillPct: number
  markPct: number
  tone: 'ok' | 'warn' | 'bad'
  /** O que o alvo marca: a média, o máximo anterior ou o novo máximo (null = sem histórico) */
  mark: 'media' | 'max' | 'novoMax' | null
  markCents: Cents | null
}

/**
 * Barra única do redesenho: verde até a média; passou dela, laranja até o máximo anterior; passou do máximo,
 * vermelho e o alvo vira o "novo máximo". O maior valor fica a 1/1,1 da barra (sobra um respiro no fim).
 */
export function targetBar(current: Cents, average: Cents | null, max: Cents | null): TargetBar {
  const top = Math.max(current, average ?? 0, max ?? 0)
  const pct = (c: number) => (top > 0 ? (Math.max(0, c) / (top * 1.1)) * 100 : 0)
  const fillPct = pct(current)
  if (average === null) return { fillPct, markPct: 0, tone: 'ok', mark: null, markCents: null }
  if (current <= average) return { fillPct, markPct: pct(average), tone: 'ok', mark: 'media', markCents: average }
  const prevMax = Math.max(max ?? average, average)
  if (current <= prevMax) return { fillPct, markPct: pct(prevMax), tone: 'warn', mark: 'max', markCents: prevMax }
  return { fillPct, markPct: fillPct, tone: 'bad', mark: 'novoMax', markCents: current }
}
