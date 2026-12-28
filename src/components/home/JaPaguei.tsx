import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { useInsertTransactions, type AccountRow, type CardRow } from '../../data/finance'
import type { Invoice } from '../../domain/planning'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { Money } from '../Money'
import { useToast } from '../Toast'
import { Button } from '../ui'
import { Icon } from '../icons'

/**
 * "Já paguei": registra o pagamento do que falta da fatura, saindo da conta que paga o cartão, com a
 * data de hoje e o vencimento da fatura. Quando o extrato da conta (ou a fatura seguinte) trouxer o
 * mesmo pagamento, a importação o reconhece e não conta de novo.
 */
export function JaPaguei({ card, invoice, accounts }: { card: CardRow; invoice: Invoice; accounts: AccountRow[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const insert = useInsertTransactions()
  const toast = useToast()
  const active = accounts.filter((a) => !a.archived)
  const [accountId, setAccountId] = useState(card.payment_account_id ?? active[0]?.id ?? '')
  const amount = invoice.total - invoice.paid
  const titleId = `pagar-${card.id}-${invoice.month}`
  if (amount <= 0) return null

  async function confirm() {
    if (!accountId) return
    try {
      await insert.mutateAsync([{
        kind: 'card_payment', scope: 'personal', date: todayInSaoPaulo(), amount_cents: amount, account_id: accountId, card_id: card.id,
        transfer_account_id: null, direction: null, category_id: null, description: `Pagamento da fatura ${card.nickname}`.slice(0, 120),
        notes: null, installment_number: null, installment_total: null, outside_average: false, invoice_due: invoice.due,
      }])
      dialog.current?.close()
      toast({ message: 'Pagamento da fatura registrado.' })
    } catch {
      toast({ message: 'Não foi possível registrar o pagamento.' })
    }
  }

  return (
    <>
      <Button type="button" variant="secondary" className="self-start text-sm" onClick={() => dialog.current?.showModal()}
        aria-label={`Já paguei a fatura de ${card.nickname} que vence ${formatDateBR(invoice.due)}`}>
        <Icon name="check" size={18} /> Já paguei
      </Button>
      <dialog ref={dialog} aria-labelledby={titleId}
        onClick={(e) => { if (e.target === dialog.current) dialog.current.close() }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl bg-card p-5 text-ink shadow-xl backdrop:bg-ink/40">
        <h2 id={titleId} className="mb-2 text-lg font-bold">Registrar pagamento da fatura</h2>
        <p className="text-sm text-muted">
          {card.nickname} · vence {formatDateBR(invoice.due)}. Valor que falta: <Money cents={amount} className="font-semibold text-ink" />.
          O pagamento entra com a data de hoje.
        </p>
        {active.length === 0 ? (
          <p className="mt-3 text-sm">Cadastre a conta que paga o cartão em <Link className="font-semibold text-brand underline" to="/contas">Contas e cartões</Link>.</p>
        ) : (
          <label className="mt-3 flex flex-col gap-1">
            <span className="text-sm font-medium">Paga com a conta</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3">
              {active.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
            </select>
          </label>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" disabled={!accountId || insert.isPending} onClick={() => void confirm()}>Confirmar pagamento</Button>
          <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>Cancelar</Button>
        </div>
      </dialog>
    </>
  )
}

/**
 * "Marcar todas como pagas": para faturas antigas que já foram pagas (ex.: histórico importado sem o extrato).
 * Cada pagamento entra na data do vencimento da sua fatura (ou hoje, se ainda não venceu), para o saldo da
 * conta contar só o que aconteceu depois da data de referência.
 */
export function PagarTodas({ card, invoices, accounts }: { card: CardRow; invoices: Invoice[]; accounts: AccountRow[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const insert = useInsertTransactions()
  const toast = useToast()
  const active = accounts.filter((a) => !a.archived)
  const [accountId, setAccountId] = useState(card.payment_account_id ?? active[0]?.id ?? '')
  const due = invoices.filter((i) => i.total - i.paid > 0)
  const total = due.reduce((s, i) => s + i.total - i.paid, 0)
  const titleId = `pagar-todas-${card.id}`
  if (due.length < 2) return null

  async function confirm() {
    if (!accountId) return
    const today = todayInSaoPaulo()
    try {
      await insert.mutateAsync(due.map((i) => ({
        kind: 'card_payment' as const, scope: 'personal' as const, date: i.due < today ? i.due : today, amount_cents: i.total - i.paid,
        account_id: accountId, card_id: card.id, transfer_account_id: null, direction: null, category_id: null,
        description: `Pagamento da fatura ${card.nickname}`.slice(0, 120), notes: null, installment_number: null,
        installment_total: null, outside_average: false, invoice_due: i.due,
      })))
      dialog.current?.close()
      toast({ message: `${String(due.length)} pagamentos registrados.` })
    } catch {
      toast({ message: 'Não foi possível registrar os pagamentos.' })
    }
  }

  return (
    <>
      <Button type="button" variant="secondary" className="self-start text-sm" onClick={() => dialog.current?.showModal()}>
        <Icon name="check" size={18} /> Marcar todas como pagas
      </Button>
      <dialog ref={dialog} aria-labelledby={titleId}
        onClick={(e) => { if (e.target === dialog.current) dialog.current.close() }}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl bg-card p-5 text-ink shadow-xl backdrop:bg-ink/40">
        <h2 id={titleId} className="mb-2 text-lg font-bold">Marcar {due.length} faturas como pagas</h2>
        <p className="text-sm text-muted">
          {card.nickname}: <Money cents={total} className="font-semibold text-ink" /> no total. Cada pagamento entra na data do
          vencimento da sua fatura. Use só se elas já foram pagas e o extrato da conta não vai ser importado.
        </p>
        {active.length > 0 && (
          <label className="mt-3 flex flex-col gap-1">
            <span className="text-sm font-medium">Pagas com a conta</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3">
              {active.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
            </select>
          </label>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" disabled={!accountId || insert.isPending} onClick={() => void confirm()}>Confirmar</Button>
          <Button type="button" variant="ghost" onClick={() => dialog.current?.close()}>Cancelar</Button>
        </div>
      </dialog>
    </>
  )
}
