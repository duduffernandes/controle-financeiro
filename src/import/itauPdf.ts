import { formatCents, type Cents } from '../lib/money'
import type { IsoDate } from '../lib/dates'
import { parseAmount } from './amounts'
import { billingDate, previousDue, yearForDayMonth } from './billing'
import type { ParseResult, ParsedRow, UnreadableRow } from './types'

const MONEY = String.raw`-?\d{1,3}(?:\.\d{3})*,\d{2}`
const ITEM = new RegExp(String.raw`^(\d{2})/(\d{2})\s+(.+?)\s+(${MONEY})$`)
const STARTS_WITH_DATE = /^\d{2}\/\d{2}\s/
const INSTALLMENT = /\s(\d{2})\/(\d{2})$/

/** Fatura de cartão do Itaú (não o extrato da conta). */
export function isItauInvoice(lines: string[]): boolean {
  const text = lines.join('\n')
  return /Lançamentos: compras e saques/.test(text) && /Vencimento:\s*\d{2}\/\d{2}\/\d{4}/.test(text)
}

function amountAfter(lines: string[], re: RegExp): Cents | null {
  for (const l of lines) {
    const m = re.exec(l)
    if (m?.[1]) return parseAmount(m[1])
  }
  return null
}

/** "Limite total de crédito 9.999,99" ou "Limite total de crédito:" com "R$ 9.999,99" na linha de baixo. */
function creditLimit(lines: string[]): Cents | null {
  const re = new RegExp(String.raw`^Limite total de crédito:?\s*(?:R\$\s*)?(${MONEY})?$`)
  for (let i = 0; i < lines.length; i++) {
    const m = re.exec(lines[i] ?? '')
    if (!m) continue
    const value = m[1] ?? new RegExp(String.raw`^(?:R\$\s*)?(${MONEY})$`).exec(lines[i + 1] ?? '')?.[1]
    if (value) return parseAmount(value)
  }
  return null
}

/**
 * Fatura do Itaú já em linhas (`toLines(…, 2)`). Na fatura, compra é positiva e crédito negativo; aqui
 * vira a convenção do app (saída negativa). O pagamento paga a fatura ANTERIOR; o resto, esta.
 */
export function parseItauPdf(lines: string[]): ParseResult {
  const dueMatch = lines.map((l) => /Vencimento:\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(l)).find((m) => m !== null)
  if (!dueMatch) throw new Error('Vencimento não encontrado')
  const due: IsoDate = `${dueMatch[3] ?? ''}-${dueMatch[2] ?? ''}-${dueMatch[1] ?? ''}`
  const last4 = lines.map((l) => /Cartão\s+\d{4}[.\s]X{4}[.\s]X{4}[.\s](\d{4})/.exec(l)?.[1]).find((v) => v !== undefined) ?? null
  const stated = amountAfter(lines, new RegExp(String.raw`^(?:L\s+)?Total dos lançamentos atuais\s+(${MONEY})$`))
    ?? amountAfter(lines, new RegExp(String.raw`^(?:L\s+)?Lançamentos atuais\s+(${MONEY})$`))

  const rows: ParsedRow[] = []
  const unreadable: UnreadableRow[] = []
  let section: 'none' | 'payments' | 'purchases' | 'done' = 'none'
  let sum = 0
  lines.forEach((line, i) => {
    if (section === 'done') return
    if (/^Pagamentos efetuados/.test(line)) { section = 'payments'; return }
    if (/^Lançamentos: compras e saques/.test(line)) { section = 'purchases'; return }
    if (/^Compras parceladas - próximas faturas/.test(line)) { section = 'done'; return }
    if (section === 'none' || !STARTS_WITH_DATE.test(line)) return
    const m = ITEM.exec(line)
    const value = m?.[4] ? parseAmount(m[4]) : null
    if (!m || value === null) {
      unreadable.push({ line: i + 1, raw: line, reason: 'Linha com data, mas sem valor legível' })
      return
    }
    let description = (m[3] ?? '').trim()
    const inst = INSTALLMENT.exec(description)
    const installment = inst ? { number: Number(inst[1]), total: Number(inst[2]) } : null
    const validInst = installment && installment.number >= 1 && installment.number <= installment.total && installment.total >= 2 ? installment : null
    if (validInst) description = description.slice(0, description.length - (inst?.[0].length ?? 0)).trim()
    const original = yearForDayMonth(Number(m[1]), Number(m[2]), due)
    const payment = section === 'payments'
    if (!payment) sum += value
    rows.push({
      line: i + 1,
      date: payment ? original : billingDate(original, validInst, due),
      signedCents: -value,
      description,
      externalId: null,
      original: line,
      ...(validInst ? { installment: validInst } : {}),
      invoiceDue: payment ? previousDue(due) : due,
    })
  })
  const warnings: string[] = []
  if (stated !== null && stated !== sum) {
    warnings.push(`A soma das compras (${formatCents(sum)}) não bate com o total da fatura (${formatCents(stated)}). Confira na revisão.`)
  }
  return {
    format: 'pdf', statementType: 'card', bank: 'Itaú', rows, unreadable, ledgerBalance: null, warnings,
    card: { last4, due, statedTotalCents: stated, sumCents: sum, creditLimitCents: creditLimit(lines) },
  }
}
