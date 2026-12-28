import type { VsAverage } from './dashboard'

/** Selo de evento: ícone + cor + texto (nunca só cor). */
export type IndicatorKind = 'up_bad' | 'down_good' | 'up_good' | 'down_bad' | 'equal' | 'risk' | 'danger' | 'paid'

/** Escolhe o selo de uma comparação com a média, conforme o que é bom (subir ou descer). */
export function indicatorFor(vs: VsAverage, goodWhen: 'up' | 'down'): IndicatorKind | null {
  if (vs.verdict === null) return null
  if (vs.verdict === 'within') return 'equal'
  const up = vs.verdict === 'above'
  if (goodWhen === 'up') return up ? 'up_good' : 'down_bad'
  return up ? 'up_bad' : 'down_good'
}
