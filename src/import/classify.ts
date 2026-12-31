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
  /** Nula quando a regra só lembra o tipo (ex.: sempre Transferência) */
  categoryId: string | null
  scope: 'personal' | 'household' | null
  /** Tipo lembrado; nulo = o app sugere o tipo pelo extrato */
  kind?: TxKind | null
  /** "A receber": gasto sempre desta pessoa, ou (kind settlement) recebimento dela */
  personId?: string | null
  /** "Mostrar com este nome": a descrição vira este nome ao importar */
  renameTo?: string | null
}

/** Regras "fazer sempre assim para este estabelecimento". */
export function applyRules(description: string, rules: CategoryRule[]): CategoryRule | null {
  const key = merchantKey(description)
  if (!key) return null
  // Duas regras sobrepostas ("posto" e "posto exemplo"): vale a mais específica, a de texto mais longo
  return rules.find((r) => r.pattern === key)
    ?? rules.filter((r) => key.startsWith(`${r.pattern} `)).sort((a, b) => b.pattern.length - a.pattern.length)[0] ?? null
}

const OUT_KINDS: ReadonlySet<ImportKind> = new Set(['expense', 'transfer', 'card_payment'])
const IN_KINDS: ReadonlySet<ImportKind> = new Set(['income', 'refund', 'transfer'])
/**
 * Tipo final da linha: o da regra ("fazer sempre assim", ideia 7) quando houver, só no extrato da conta
 * e só se combinar com o sentido do dinheiro (uma regra nunca vira saída em entrada). Linha ignorada continua ignorada.
 */
export function kindWithRule(guess: ImportKind, rule: Pick<CategoryRule, 'kind'> | null, row: Pick<ParsedRow, 'signedCents'>, source: 'account' | 'card'): ImportKind {
  const k = rule?.kind
  if (!k || guess === 'ignore' || source !== 'account') return guess
  // Regra de recebimento ("A receber"): só dinheiro que ENTROU na conta
  if (k === 'settlement') return row.signedCents > 0 ? 'settlement' : guess
  return (row.signedCents < 0 ? OUT_KINDS : IN_KINDS).has(k) ? k : guess
}

/**
 * "A receber": um Pix que entrou com o valor EXATO do que uma pessoa deve (só uma pessoa com esse valor)
 * provavelmente é o acerto dela. Devolve o id da pessoa ou null.
 */
export function suggestReceipt(row: Pick<ParsedRow, 'signedCents'>, open: readonly { personId: string; due: number }[]): string | null {
  if (row.signedCents <= 0) return null
  const same = open.filter((o) => o.due === row.signedCents)
  return same.length === 1 ? (same[0]?.personId ?? null) : null
}
