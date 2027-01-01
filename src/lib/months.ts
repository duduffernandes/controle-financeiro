import type { IsoDate } from './dates'

export type YearMonth = string // "aaaa-mm"

export function monthOf(date: IsoDate): YearMonth {
  return date.slice(0, 7)
}

export function shiftMonth(ym: YearMonth, delta: number): YearMonth {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const idx = y * 12 + (m - 1) + delta
  return `${Math.floor(idx / 12)}-${((idx % 12) + 1).toString().padStart(2, '0')}`
}

const NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function monthLabel(ym: YearMonth): string {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const name = NAMES[m - 1] ?? ''
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${y}`
}

/** "Jan/27": mês curto para telas estreitas (o nome completo vai para o leitor de tela). */
export function shortMonth(ym: YearMonth): string {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const name = NAMES[m - 1] ?? ''
  return `${name.charAt(0).toUpperCase()}${name.slice(1, 3)}/${String(y % 100).padStart(2, '0')}`
}

/** "1 mês" / "N meses". */
export const monthsText = (n: number) => `${n} ${n === 1 ? 'mês' : 'meses'}`
