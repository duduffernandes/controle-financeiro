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
}

export interface UnreadableRow {
  line: number
  raw: string
  reason: string
}

export interface ParseResult {
  format: 'ofx' | 'csv'
  /** Conta corrente ou cartão, quando o arquivo diz */
  statementType: 'bank' | 'card' | 'unknown'
  bank: string | null
  rows: ParsedRow[]
  unreadable: UnreadableRow[]
  ledgerBalance: { cents: Cents; date: IsoDate } | null
  warnings: string[]
}
