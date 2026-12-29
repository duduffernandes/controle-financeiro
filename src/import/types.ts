import type { Cents } from '../lib/money'
import type { IsoDate } from '../lib/dates'

/** Uma linha lida de um arquivo, antes de virar lançamento. Valor COM sinal: negativo = saiu. */
export interface ParsedRow {
  /** Posição no arquivo (1 = primeira linha de dados), para mostrar ao usuário */
  line: number
  date: IsoDate
  signedCents: Cents
  description: string
  /** Identificador do banco (FITID no OFX), quando existir */
  externalId: string | null
  /** Texto original do extrato, guardado só para o dono */
  original: string
  /** Parcela informada pelo arquivo (Excel do Itaú: coluna "Parcelamento") */
  installment?: { number: number; total: number }
  /** Vencimento da fatura a que a linha pertence (faturas de cartão) */
  invoiceDue?: IsoDate
}

export interface UnreadableRow {
  line: number
  raw: string
  reason: string
}

export interface ParseResult {
  format: 'ofx' | 'csv' | 'pdf' | 'xlsx'
  /** Conta corrente ou cartão, quando o arquivo diz */
  statementType: 'bank' | 'card' | 'unknown'
  bank: string | null
  rows: ParsedRow[]
  unreadable: UnreadableRow[]
  ledgerBalance: { cents: Cents; date: IsoDate } | null
  warnings: string[]
  /** Fatura de cartão: final do cartão, vencimento, total informado e soma das compras lidas */
  card?: { last4: string | null; due: IsoDate; statedTotalCents: Cents | null; sumCents: Cents; creditLimitCents?: Cents | null }
  /** Extrato da conta: limite da conta (cheque especial) contratado, quando o arquivo diz */
  accountLimitCents?: Cents | null
}
