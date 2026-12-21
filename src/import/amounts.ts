import type { Cents } from '../lib/money'
import type { IsoDate } from '../lib/dates'
import { isIsoDate } from '../lib/dates'

/**
 * Converte valores de extrato para centavos sem ponto flutuante.
 * Aceita "1234.56", "-1.234,56", "1,234.56", "(12,30)", "R$ 10", "12,3", "+5".
 * Decide o separador decimal pelo ÚLTIMO "." ou "," seguido de 1 ou 2 dígitos.
 */
export function parseAmount(input: string): Cents | null {
  let s = input.trim().replace(/R\$|\s|\u00a0/g, '')
  if (s === '') return null
  let negative = false
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1) }
  if (/^[-−]/.test(s)) { negative = !negative; s = s.slice(1) }
  else if (s.startsWith('+')) s = s.slice(1)
  if (s.endsWith('-')) { negative = !negative; s = s.slice(0, -1) }
  if (!/^\d[\d.,]*$/.test(s)) return null

  let intPart = s
  let dec = ''
  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  if (lastDot >= 0 && lastComma >= 0) {
    // Os dois aparecem: o último é o decimal.
    const decSep = lastDot > lastComma ? '.' : ','
    const thouSep = decSep === '.' ? ',' : '.'
    const at = s.lastIndexOf(decSep)
    intPart = s.slice(0, at)
    dec = s.slice(at + 1)
    if (!new RegExp(`^\\d{1,3}(\\${thouSep}\\d{3})*$`).test(intPart)) return null
    intPart = intPart.split(thouSep).join('')
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? '.' : ','
    const pieces = s.split(sep)
    const after = pieces[pieces.length - 1] ?? ''
    if (pieces.length > 2 || after.length === 3) {
      // Separador de milhar: "1.234", "1.234.567"
      if (!pieces.slice(1).every((p) => p.length === 3)) return null
      intPart = pieces.join('')
    } else {
      intPart = pieces[0] ?? ''
      dec = after
    }
  }
  if (dec.length > 2) {
    if (!/^\d{2}0+$/.test(dec)) return null // "12.3400" -> "12.34"; mais casas reais: recusa
    dec = dec.slice(0, 2)
  }
  if (intPart === '') intPart = '0'
  if (!/^\d+$/.test(intPart) || !/^\d*$/.test(dec)) return null
  const cents = Number(intPart) * 100 + Number(dec.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) return null
  return negative ? -cents : cents
}

/** Datas comuns em extratos brasileiros. */
export function parseDate(input: string, hint: 'dmy' | 'ymd' | 'auto' = 'auto'): IsoDate | null {
  const s = input.trim()
  let y: string | undefined, m: string | undefined, d: string | undefined
  let r = /^(\d{4})(\d{2})(\d{2})/.exec(s) // OFX: 20260310120000[-3:BRT]
  if (r && hint !== 'dmy') [, y, m, d] = r
  else if ((r = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) [, y, m, d] = r
  else if ((r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s))) {
    ;[, d, m, y] = r
    if (y && y.length === 2) y = `20${y}`
  }
  if (!y || !m || !d) return null
  const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  return isIsoDate(iso) ? iso : null
}
