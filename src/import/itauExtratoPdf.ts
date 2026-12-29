import { formatCents, type Cents } from '../lib/money'
import { formatDateBR, type IsoDate } from '../lib/dates'
import { parseAmount } from './amounts'
import type { ParseResult, ParsedRow, UnreadableRow } from './types'

const MONEY = String.raw`-?\d{1,3}(?:\.\d{3})*,\d{2}`
const ROW = new RegExp(String.raw`^(\d{2})/(\d{2})/(\d{4})\s+(.+?)\s+(${MONEY})$`)
/** "SALDO TOTAL DISPONÍVEL DIA" (às vezes "DISPONÃVEL"), "SALDO ANTERIOR" e afins não são lançamentos. */
const BALANCE = /^SALDO\b/i

export function isItauStatement(lines: string[]): boolean {
  return lines.some((l) => /^extrato conta corrente/i.test(l))
}

/**
 * Extrato da conta corrente do Itaú, já em linhas (`toLines(…, 1)`), do mais novo ao mais antigo.
 * Confere cada saldo do dia com o saldo anterior + os lançamentos até aquele dia.
 */
export function parseItauStatement(lines: string[]): ParseResult {
  const start = lines.findIndex((l) => /^data\s+lançamentos\s+valor/i.test(l))
  const endAt = lines.findIndex((l, i) => i > start && /^posição consolidada/i.test(l))
  const body = lines.slice(start + 1, endAt === -1 ? undefined : endAt)
  const read: ParsedRow[] = []
  const unreadable: UnreadableRow[] = []
  const dayBalances: { date: IsoDate; cents: Cents }[] = []
  const openings: { date: IsoDate; cents: Cents }[] = []
  body.forEach((line, i) => {
    if (!/^\d{2}\/\d{2}\/\d{4}\s/.test(line)) return
    const n = start + 2 + i
    const m = ROW.exec(line)
    const value = m?.[5] ? parseAmount(m[5]) : null
    if (!m || value === null) {
      unreadable.push({ line: n, raw: line, reason: 'Linha com data, mas sem valor legível' })
      return
    }
    const date: IsoDate = `${m[3] ?? ''}-${m[2] ?? ''}-${m[1] ?? ''}`
    const text = (m[4] ?? '').trim()
    if (BALANCE.test(text)) {
      if (/^SALDO ANTERIOR/i.test(text)) openings.push({ date, cents: value })
      else dayBalances.push({ date, cents: value })
      return
    }
    // O Pix traz a data da operação colada no fim ("PIX TRANSF FULANA 27/12"): tira para não virar "parcela".
    const description = text.replace(/\s?\d{2}\/\d{2}$/, '').trim() || text
    read.push({ line: n, date, signedCents: value, description, externalId: null, original: line })
  })
  const rows = read.reverse()
  const warnings: string[] = []
  const open = openings[0] ?? null
  if (open) {
    for (const b of dayBalances) {
      const calc = open.cents + rows.filter((r) => r.date <= b.date).reduce((s, r) => s + r.signedCents, 0)
      if (calc !== b.cents) {
        warnings.push(`O saldo do dia ${formatDateBR(b.date)} não bate (no extrato ${formatCents(b.cents)}, somando os lançamentos ${formatCents(calc)}). Confira na revisão.`)
      }
    }
  }
  const last = rows[rows.length - 1]
  const latest = [...dayBalances].sort((a, b) => a.date.localeCompare(b.date)).pop()
  let ledgerBalance: ParseResult['ledgerBalance'] = null
  if (open && last) ledgerBalance = { cents: open.cents + rows.reduce((s, r) => s + r.signedCents, 0), date: last.date }
  else if (latest) ledgerBalance = { cents: latest.cents + rows.filter((r) => r.date > latest.date).reduce((s, r) => s + r.signedCents, 0), date: last?.date ?? latest.date }
  const limitLine = lines.map((l) => /^\(\+\) LIMITE DA CONTA TOTAL\s+(?:R\$\s*)?([\d.]+,\d{2})$/i.exec(l) ?? /^LIMITE DA CONTA CONTRATADO\s+(?:R\$\s*)?([\d.]+,\d{2})$/i.exec(l))
    .find((m) => m !== null)?.[1]
  const accountLimitCents = limitLine ? parseAmount(limitLine) : null
  return { format: 'pdf', statementType: 'bank', bank: 'Itaú', rows, unreadable, ledgerBalance, warnings, accountLimitCents }
}
