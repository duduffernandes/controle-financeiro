import { parseAmount, parseDate } from './amounts'
import type { ParseResult, ParsedRow, UnreadableRow } from './types'

export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const sample = text.split(/\r?\n/).slice(0, 10).join('\n')
  const count = (c: string) => sample.split(c).length - 1
  const options: [',' | ';' | '\t', number][] = [[';', count(';')], ['\t', count('\t')], [',', count(',')]]
  options.sort((a, b) => b[1] - a[1])
  return options[0]?.[0] ?? ','
}

/** CSV com aspas, aspas duplicadas e quebras de linha dentro de aspas. */
export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === delimiter) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((f) => f.trim() !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((f) => f.trim() !== '')) rows.push(row)
  return rows
}

/** Modelo de importação CSV que a pessoa monta e salva (índices de coluna, começando em 0). */
export interface CsvTemplate {
  name: string
  delimiter: ',' | ';' | '\t'
  skipRows: number
  dateColumn: number
  dateFormat: 'dmy' | 'ymd' | 'auto'
  descriptionColumns: number[]
  /** 'single': uma coluna com sinal; 'split': colunas de débito e crédito */
  amountMode: 'single' | 'split'
  amountColumn: number
  debitColumn: number
  creditColumn: number
  /** Inverte o sinal (ex.: fatura de cartão em que a compra vem positiva) */
  invert: boolean
}

export function applyCsvTemplate(text: string, t: CsvTemplate): ParseResult {
  const all = parseCsv(text, t.delimiter)
  const data = all.slice(t.skipRows)
  const rows: ParsedRow[] = []
  const unreadable: UnreadableRow[] = []
  data.forEach((cols, i) => {
    const line = i + 1 + t.skipRows
    const raw = cols.join(t.delimiter === '\t' ? ' | ' : t.delimiter).slice(0, 200)
    const date = parseDate(cols[t.dateColumn] ?? '', t.dateFormat)
    let cents: number | null
    if (t.amountMode === 'single') cents = parseAmount(cols[t.amountColumn] ?? '')
    else {
      const debit = parseAmount(cols[t.debitColumn] ?? '') ?? 0
      const credit = parseAmount(cols[t.creditColumn] ?? '') ?? 0
      cents = (cols[t.debitColumn] ?? '').trim() === '' && (cols[t.creditColumn] ?? '').trim() === '' ? null : credit - Math.abs(debit)
    }
    const description = t.descriptionColumns.map((c) => (cols[c] ?? '').trim()).filter(Boolean).join(' - ')
    if (!date) return unreadable.push({ line, raw, reason: 'Data ausente ou inválida' })
    if (cents === null) return unreadable.push({ line, raw, reason: 'Valor ausente ou inválido' })
    if (cents === 0) return unreadable.push({ line, raw, reason: 'Valor zero (ignorado, confira se esperado)' })
    rows.push({ line, date, signedCents: t.invert ? -cents : cents, description: description || 'Sem descrição', externalId: null, original: description })
  })
  return { format: 'csv', statementType: 'unknown', bank: null, rows, unreadable, ledgerBalance: null,
    warnings: rows.length === 0 ? ['Nenhuma linha válida com este modelo. Confira as colunas.'] : [] }
}
