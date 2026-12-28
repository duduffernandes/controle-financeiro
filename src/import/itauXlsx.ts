import { formatCents } from '../lib/money'
import type { IsoDate } from '../lib/dates'
import { billingDate, previousDue } from './billing'
import type { ParseResult, ParsedRow, UnreadableRow } from './types'
import type { Cell } from './xlsx'

const PAYMENT = /^pagamento\b/i

/** Número serial de data do Excel (sistema 1900) → ISO. */
export function excelDate(serial: number): IsoDate {
  const ms = Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000
  return new Date(ms).toISOString().slice(0, 10)
}

const str = (c: Cell | undefined) => (typeof c === 'string' ? c.trim() : '')
const toCents = (n: number) => Math.round(n * 100)

export function isItauXlsx(grid: Cell[][]): boolean {
  return grid.some((r) => /^Fatura Aberta/i.test(str(r[1]))) && grid.some((r) => str(r[1]) === 'Data' && str(r[2]) === 'Lançamento')
}

/**
 * Fatura (aberta) do Itaú baixada em Excel. Compra positiva / crédito negativo na planilha; aqui saída
 * negativa. O pagamento listado é o da fatura ANTERIOR.
 */
export function parseItauXlsx(grid: Cell[][]): ParseResult {
  const cardHead = grid.findIndex((r) => str(r[1]) === 'Cartão')
  const cardRow = cardHead >= 0 ? grid[cardHead + 1] : undefined
  const dueCell = cardRow?.[8]
  if (typeof dueCell !== 'number') throw new Error('Vencimento não encontrado')
  const due = excelDate(dueCell)
  const last4 = /final\s+(\d{4})\b/i.exec(str(cardRow?.[1]))?.[1] ?? null
  const partial = cardRow?.[6]
  const stated = typeof partial === 'number' ? toCents(partial) : null
  const head = grid.findIndex((r) => str(r[1]) === 'Data' && str(r[2]) === 'Lançamento')
  const rows: ParsedRow[] = []
  const unreadable: UnreadableRow[] = []
  let sum = 0
  for (let i = head + 1; head >= 0 && i < grid.length; i++) {
    const r = grid[i] ?? []
    if (/^Subtotal/i.test(str(r[3])) || (r[1] === undefined && r[2] === undefined)) break
    const [date, desc, inst, value] = [r[1], str(r[2]), str(r[3]), r[4]]
    if (typeof date !== 'number' || typeof value !== 'number' || !desc) {
      unreadable.push({ line: i + 1, raw: r.map((c) => (c === null ? '' : String(c))).join(' | ').trim(), reason: 'Linha sem data, descrição ou valor' })
      continue
    }
    const m = /Parcela\s+(\d{1,2})\s+de\s+(\d{1,2})/i.exec(inst)
    const installment = m ? { number: Number(m[1]), total: Number(m[2]) } : null
    const cents = toCents(value)
    const payment = PAYMENT.test(desc) && cents < 0
    if (!payment) sum += cents
    const original = excelDate(date)
    rows.push({
      line: i + 1,
      date: payment ? original : billingDate(original, installment, due),
      signedCents: -cents,
      description: desc.replace(/\s{2,}/g, ' '),
      externalId: null,
      original: [desc, inst].filter(Boolean).join(' '),
      ...(installment ? { installment } : {}),
      invoiceDue: payment ? previousDue(due) : due,
    })
  }
  const warnings: string[] = []
  if (stated !== null && stated !== sum) {
    warnings.push(`A soma das compras (${formatCents(sum)}) não bate com o total da fatura (${formatCents(stated)}). Confira na revisão.`)
  }
  return {
    format: 'xlsx', statementType: 'card', bank: 'Itaú', rows, unreadable, ledgerBalance: null, warnings,
    card: { last4, due, statedTotalCents: stated, sumCents: sum },
  }
}
