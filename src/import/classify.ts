import type { TxKind } from '../domain/types'
import { merchantKey } from '../domain/suggest'
import type { ParsedRow } from './types'

export type ImportKind = TxKind | 'ignore'

const PAYMENT = /PAGAMENTO\s+(DE\s+)?FATURA|PAG(TO)?\.?\s+FATURA|PGTO\s+FATURA|PAGAMENTO\s+CART|FATURA\s+CART|^FATURA\s/i
const PAYMENT_RECEIVED = /PAGAMENTO\s+RECEBIDO|PAGAMENTO\s+EFETUADO|PAGTO\s+RECEBIDO|CREDITO\s+DE\s+PAGAMENTO|PAGAMENTO\s+DEB/i
const TRANSFER = /TRANSF(ERENCIA|\.)?\s+(ENTRE|P\/?\s*CONTA|MESMA\s+TITULARIDADE)/i
// Investir é gasto (o dinheiro investido é acompanhado em outro app); o resgate volta como entrada.
const INVESTMENT = /APLICA[CÇ][AÃ]O|\bCDB\b|\bRDB\b|INVEST|POUPAN[CÇ]A|TESOURO/i
const REFUND = /ESTORNO|DEVOLU[CÇ][AÃ]O|REEMBOLSO|CHARGEBACK|CANCELAMENTO/i

/**
 * Sugere o tipo de cada linha. Na conta: negativo = gasto, positivo = receita.
 * No cartão: compra = gasto; o pagamento recebido vira "pagamento de fatura" quando o cartão tem
 * conta de pagamento (`cardPaysFrom`); senão fica como "ignorar". A duplicidade com o extrato da
 * conta é resolvida na revisão ("já importado pela outra conta").
 */
export function guessKind(row: ParsedRow, source: 'account' | 'card', opts: { cardPaysFrom?: boolean } = {}): ImportKind {
  const d = row.description
  if (source === 'card') {
    if (row.signedCents > 0 && (PAYMENT_RECEIVED.test(d) || PAYMENT.test(d))) return opts.cardPaysFrom ? 'card_payment' : 'ignore'
    if (PAYMENT_RECEIVED.test(d)) return 'ignore'
    if (row.signedCents > 0) return 'refund'
    return 'expense'
  }
  if (PAYMENT.test(d) && row.signedCents < 0) return 'card_payment'
  if (TRANSFER.test(d)) return 'transfer'
  if (INVESTMENT.test(d) && row.signedCents < 0) return 'expense'
  if (REFUND.test(d) && row.signedCents > 0) return 'refund'
  return row.signedCents < 0 ? 'expense' : 'income'
}

export interface CategoryRule {
  pattern: string
  categoryId: string
  scope: 'personal' | 'household' | null
}

/** Regras "fazer sempre assim para este estabelecimento". */
export function applyRules(description: string, rules: CategoryRule[]): CategoryRule | null {
  const key = merchantKey(description)
  if (!key) return null
  // Duas regras sobrepostas ("posto" e "posto exemplo"): vale a mais específica, a de texto mais longo
  return rules.find((r) => r.pattern === key)
    ?? rules.filter((r) => key.startsWith(`${r.pattern} `)).sort((a, b) => b.pattern.length - a.pattern.length)[0] ?? null
}
