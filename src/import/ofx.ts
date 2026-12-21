import { parseAmount, parseDate } from './amounts'
import type { ParseResult, ParsedRow, UnreadableRow } from './types'

const BANKS: Record<string, string> = {
  '341': 'Itaú', '260': 'Nubank', '0260': 'Nubank', '001': 'Banco do Brasil', '1': 'Banco do Brasil',
  '237': 'Bradesco', '033': 'Santander', '104': 'Caixa', '077': 'Inter', '336': 'C6',
}

/** Valor de uma tag "folha" do OFX (com ou sem fechamento). */
function leaf(block: string, tag: string): string | null {
  const r = new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i').exec(block)
  const v = r?.[1]?.trim()
  return v ? v : null
}

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
}

/**
 * Lê OFX 1.x (SGML, tags sem fechamento) e 2.x (XML).
 * Linhas que não puderem ser lidas com segurança vão para `unreadable`, nunca somem.
 */
export function parseOfx(text: string): ParseResult {
  const warnings: string[] = []
  const upper = text.toUpperCase()
  if (!upper.includes('<OFX>')) {
    return { format: 'ofx', statementType: 'unknown', bank: null, rows: [], unreadable: [], ledgerBalance: null,
      warnings: ['O arquivo não parece ser um OFX válido.'] }
  }
  const statementType = upper.includes('<CCSTMTRS>') || upper.includes('<CREDITCARDMSGSRSV1>') ? 'card'
    : upper.includes('<STMTRS>') ? 'bank' : 'unknown'
  const bankId = leaf(text, 'BANKID')
  const org = leaf(text, 'ORG')
  const bank = (bankId && BANKS[bankId.replace(/^0+(?=\d{3})/, '')]) ?? BANKS[bankId ?? ''] ?? org ?? null

  // Cada transação começa em <STMTTRN>; termina em </STMTTRN> ou no próximo <STMTTRN>/fim da lista.
  const parts = text.split(/<STMTTRN>/i).slice(1)
  const rows: ParsedRow[] = []
  const unreadable: UnreadableRow[] = []
  parts.forEach((rawPart, i) => {
    const block = rawPart.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0] ?? ''
    const line = i + 1
    const raw = block.replace(/\s+/g, ' ').trim().slice(0, 200)
    const dateText = leaf(block, 'DTPOSTED') ?? leaf(block, 'DTUSER')
    const amountText = leaf(block, 'TRNAMT')
    const date = dateText ? parseDate(dateText, 'ymd') : null
    const cents = amountText ? parseAmount(amountText) : null
    const name = leaf(block, 'NAME')
    const memo = leaf(block, 'MEMO')
    const description = decodeEntities([name, memo].filter(Boolean).filter((v, idx, arr) => arr.indexOf(v) === idx).join(' - '))
    if (!date) return unreadable.push({ line, raw, reason: 'Data ausente ou inválida' })
    if (cents === null) return unreadable.push({ line, raw, reason: 'Valor ausente ou inválido' })
    if (cents === 0) return unreadable.push({ line, raw, reason: 'Valor zero (ignorado, confira se esperado)' })
    rows.push({
      line, date, signedCents: cents,
      description: description || leaf(block, 'TRNTYPE') || 'Sem descrição',
      externalId: leaf(block, 'FITID'),
      original: description,
    })
  })

  let ledgerBalance: ParseResult['ledgerBalance'] = null
  const ledger = /<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|$)/i.exec(text)?.[1]
  if (ledger) {
    const cents = parseAmount(leaf(ledger, 'BALAMT') ?? '')
    const date = parseDate(leaf(ledger, 'DTASOF') ?? '', 'ymd')
    if (cents !== null && date) ledgerBalance = { cents, date }
  }
  if (parts.length === 0) warnings.push('Nenhum lançamento encontrado no arquivo.')
  return { format: 'ofx', statementType, bank, rows, unreadable, ledgerBalance, warnings }
}
