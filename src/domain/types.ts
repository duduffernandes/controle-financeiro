import type { Cents } from '../lib/money'
import type { IsoDate } from '../lib/dates'

/**
 * Tipos de lançamento. O valor (amountCents) é sempre POSITIVO; o tipo diz o sentido.
 * - expense:      gasto (sai da conta ou entra na fatura do cartão)
 * - income:       receita (entra na conta)
 * - refund:       estorno de um gasto (volta para a conta ou abate da fatura)
 * - transfer:     entre contas próprias (inclui aplicação e resgate): não é gasto nem receita
 * - card_payment: pagamento de fatura (sai da conta, abate do cartão): não é gasto
 * - settlement:   Pix de acerto entre o casal: não é gasto nem receita
 */
export type TxKind = 'expense' | 'income' | 'refund' | 'transfer' | 'card_payment' | 'settlement'
export type Scope = 'personal' | 'household'
export type Direction = 'in' | 'out'

export interface Tx {
  id: string
  ownerId: string
  kind: TxKind
  scope: Scope
  date: IsoDate
  amountCents: Cents
  accountId: string | null
  cardId: string | null
  /** Conta de destino (transfer) */
  transferAccountId: string | null
  /** Só para settlement: 'in' recebi, 'out' paguei */
  direction: Direction | null
  categoryId: string | null
  description: string
  installmentNumber: number | null
  installmentTotal: number | null
  outsideAverage: boolean
  /** Vencimento da fatura a que o lançamento do cartão pertence, quando o banco informa */
  invoiceDue?: IsoDate | null
  /** "A receber": pessoa dona do gasto/estorno (ou de quem é o recebimento, no settlement) */
  personId?: string | null
  /** Só uma parte do gasto é da pessoa (nulo = o valor inteiro) */
  personCents?: number | null
}

export interface Account {
  id: string
  ownerId: string
  referenceBalanceCents: Cents
  referenceDate: IsoDate
}
