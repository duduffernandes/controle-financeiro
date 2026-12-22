import type { Cents } from '../lib/money'
import type { IsoDate } from '../lib/dates'
import { daysInMonth } from '../lib/dates'
import type { Account, Tx } from './types'

/** Regras 1–4: só gasto e estorno mexem no "gasto". Estorno reduz a categoria original. */
export function spendingEffect(tx: Pick<Tx, 'kind' | 'amountCents'>): Cents {
  if (tx.kind === 'expense') return tx.amountCents
  if (tx.kind === 'refund') return -tx.amountCents
  return 0
}

/** Receita de verdade: só "income". Transferência, resgate e acerto não são receita. */
export function incomeEffect(tx: Pick<Tx, 'kind' | 'amountCents'>): Cents {
  return tx.kind === 'income' ? tx.amountCents : 0
}

/**
 * Regra 7: efeito no SALDO BANCÁRIO de uma conta (o que de fato entrou/saiu),
 * inclusive 100% do que foi pago pela casa. Lançamentos no cartão não mexem na conta;
 * só o pagamento da fatura mexe.
 */
export function accountEffect(tx: Tx, accountId: string): Cents {
  const a = tx.amountCents
  if (tx.kind === 'transfer') {
    if (tx.accountId === accountId && tx.transferAccountId === accountId) return 0
    if (tx.accountId === accountId) return -a
    if (tx.transferAccountId === accountId) return a
    return 0
  }
  // Compras no cartão têm accountId nulo: só o pagamento da fatura mexe na conta.
  if (tx.accountId !== accountId) return 0
  switch (tx.kind) {
    case 'expense':
    case 'card_payment':
      return -a
    case 'income':
    case 'refund':
      return a
    case 'settlement':
      return tx.direction === 'in' ? a : -a
  }
}

/** Efeito na fatura do cartão (positivo = aumenta o que se deve). */
export function cardEffect(tx: Tx, cardId: string): Cents {
  if (tx.cardId !== cardId) return 0
  if (tx.kind === 'expense') return tx.amountCents
  if (tx.kind === 'refund' || tx.kind === 'card_payment') return -tx.amountCents
  return 0
}

/** Regra 8: saldo atual = saldo de referência + lançamentos POSTERIORES à data de referência. */
export function currentBalance(account: Account, txs: Tx[], upTo?: IsoDate): Cents {
  let total = account.referenceBalanceCents
  for (const tx of txs) {
    if (tx.date <= account.referenceDate) continue
    if (upTo && tx.date > upTo) continue
    total += accountEffect(tx, account.id)
  }
  return total
}

/** Gasto por categoria (positivo), já descontando estornos. */
export function spendingByCategory(txs: Tx[]): Map<string | null, Cents> {
  const out = new Map<string | null, Cents>()
  for (const tx of txs) {
    const e = spendingEffect(tx)
    if (e === 0) continue
    out.set(tx.categoryId, (out.get(tx.categoryId) ?? 0) + e)
  }
  return out
}

/**
 * Regra 5: parcelamento. Divide o total em N parcelas inteiras em centavos.
 * Os centavos que sobram vão nas primeiras parcelas (ex.: 100 em 3 = 34, 33, 33).
 */
export function splitInstallments(totalCents: Cents, n: number): Cents[] {
  if (!Number.isInteger(n) || n < 1 || n > 72) throw new RangeError('Número de parcelas inválido')
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) throw new RangeError('Valor inválido')
  const base = Math.floor(totalCents / n)
  const rest = totalCents - base * n
  return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0))
}

/** Soma meses mantendo o dia; se o mês não tiver o dia (31, 29/02), usa o último. */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const idx = y * 12 + (m - 1) + months
  const ny = Math.floor(idx / 12)
  const nm = (idx % 12) + 1
  const nd = Math.min(d, daysInMonth(ny, nm))
  return `${ny.toString().padStart(4, '0')}-${nm.toString().padStart(2, '0')}-${nd.toString().padStart(2, '0')}`
}

export interface InstallmentDraft {
  date: IsoDate
  amountCents: Cents
  installmentNumber: number
  installmentTotal: number
}

/** Gera as parcelas, uma por mês a partir da data da compra. */
export function buildInstallments(totalCents: Cents, n: number, firstDate: IsoDate): InstallmentDraft[] {
  return splitInstallments(totalCents, n).map((amountCents, i) => ({
    date: addMonths(firstDate, i),
    amountCents,
    installmentNumber: i + 1,
    installmentTotal: n,
  }))
}

/** Dívida em aberto do cartão até hoje (compras − estornos − pagamentos). Parcelas futuras não entram. */
export function openCardDebt(txs: Tx[], cardId: string, today: IsoDate): Cents {
  let total = 0
  for (const t of txs) if (t.date <= today) total += cardEffect(t, cardId)
  return total
}

/**
 * Regra 9: disponível de verdade = saldo − faturas em aberto − contas a pagar até o fim do mês.
 * Cartão com saldo a favor (negativo) não aumenta o disponível. Conta a pagar no cartão já está na fatura:
 * não passe ela de novo em `billsDue`.
 */
export function availableNow(balance: Cents, cardDebts: Cents[], billsDue: Cents = 0): Cents {
  return balance - cardDebts.reduce((s, d) => s + Math.max(0, d), 0) - billsDue
}

/** Próximo vencimento a partir de hoje (o próprio dia conta). Dia 31 em mês curto vira o último dia. */
export function nextDueDate(today: IsoDate, dueDay: number): IsoDate {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  const clamp = (yy: number, mm: number) => Math.min(dueDay, daysInMonth(yy, mm))
  const fmt = (yy: number, mm: number, dd: number) => `${yy}-${mm.toString().padStart(2, '0')}-${dd.toString().padStart(2, '0')}`
  if (clamp(y, m) >= d) return fmt(y, m, clamp(y, m))
  const ny = m === 12 ? y + 1 : y
  const nm = m === 12 ? 1 : m + 1
  return fmt(ny, nm, clamp(ny, nm))
}
