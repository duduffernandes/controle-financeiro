import type { Cents } from '../lib/money'

/**
 * Cores do gráfico "por mês" na mesma regra da barra com alvo: verde até a média, laranja acima dela e
 * vermelho no maior mês da janela (quando passou da média). O maior mês acima da média vira a linha "máx".
 */
export function columnTones(cols: { key: string; cents: Cents | null }[], average: Cents | null): {
  tones: Record<string, 'ok' | 'warn' | 'bad'>; maxCents: Cents | null
} {
  const tones: Record<string, 'ok' | 'warn' | 'bad'> = {}
  if (average === null) return { tones, maxCents: null }
  const values = cols.flatMap((c) => (c.cents === null ? [] : [c.cents]))
  const top = values.length ? Math.max(...values) : null
  const maxCents = top !== null && top > average ? top : null
  for (const c of cols) {
    if (c.cents === null) continue
    tones[c.key] = c.cents <= average ? 'ok' : c.cents === maxCents ? 'bad' : 'warn'
  }
  return { tones, maxCents }
}
