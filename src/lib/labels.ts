import type { TxKind } from '../domain/types'

export const KIND_LABEL: Record<TxKind, string> = {
  expense: 'Gasto',
  income: 'Receita',
  refund: 'Reembolso',
  transfer: 'Transferência',
  card_payment: 'Pagamento de fatura',
  settlement: 'Pix de acerto',
}

export const ACCOUNT_TYPE_LABEL = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  investment: 'Investimento',
  cash: 'Dinheiro',
} as const
