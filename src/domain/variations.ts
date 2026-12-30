import type { Driver } from './average'

/** Variação em % contra a média (só com média > 0). */
const pctOf = (x: Driver) => (x.current - x.average) / x.average

/**
 * Os N grupos que mais variaram em PORCENTAGEM contra a média, para cima ou para baixo (mostra as assimetrias).
 * Grupos sem média (novos) só completam a lista, do maior gasto para o menor.
 */
export function topVariations(drivers: readonly Driver[], n: number): Driver[] {
  const withAvg = drivers.filter((x) => x.average > 0).sort((a, b) => Math.abs(pctOf(b)) - Math.abs(pctOf(a)))
  const fresh = drivers.filter((x) => x.average <= 0 && x.current > 0).sort((a, b) => b.current - a.current)
  return [...withAvg, ...fresh].slice(0, n)
}

/** Os N maiores gastos do mês (sem os zerados). */
export function topShares(drivers: readonly Driver[], n: number): Driver[] {
  return drivers.filter((x) => x.current > 0).sort((a, b) => b.current - a.current).slice(0, n)
}
