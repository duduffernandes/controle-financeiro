import type { TxKind } from '../domain/types'
import { merchantKey } from '../domain/suggest'
import type { ParsedRow } from './types'

export type ImportKind = TxKind | 'ignore'

const PAYMENT = /PAGAMENTO\s+(DE\s+)?FATURA|PAG(TO)?\.?\s+FATURA|PGTO\s+FATURA|PAGAMENTO\s+CART|FATURA\s+CART/i
const PAYMENT_RECEIVED = /PAGAMENTO\s+RECEBIDO|PAGAMENTO\s+EFETUADO|PAGTO\s+RECEBIDO|CREDITO\s+DE\s+PAGAMENTO/i
const TRANSFER = /APLICA[CÇ][AÃ]O|RESGATE|TRANSF(ERENCIA|\.)?\s+(ENTRE|P\/?\s*CONTA|MESMA\s+TITULARIDADE)|CDB|POUPAN[CÇ]A|RDB|INVEST/i
const REFUND = /ESTORNO|DEVOLU[CÇ][AÃ]O|REEMBOLSO|CHARGEBACK|CANCELAMENTO/i

/**
 * Sugere o tipo de cada linha. Na conta: negativo = gasto, positivo = receita.
 * No cartão: compra = gasto; "pagamento recebido" fica como "ignorar", porque o
 * pagamento já é registrado pelo lado da conta (evita contar duas vezes).
 */
export function guessKind(row: ParsedRow, source: 'account' | 'card'): ImportKind {
  const d = row.description
  if (source === 'card') {
    if (PAYMENT_RECEIVED.test(d) || (row.signedCents > 0 && PAYMENT.test(d))) return 'ignore'
    if (row.signedCents > 0) return 'refund'
    return 'expense'
  }
  if (PAYMENT.test(d) && row.signedCents < 0) return 'card_payment'
  if (TRANSFER.test(d)) return 'transfer'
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
  return rules.find((r) => r.pattern === key) ?? rules.find((r) => key.startsWith(`${r.pattern} `)) ?? null
}
