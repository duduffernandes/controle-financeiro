import { useState, type FormEvent } from 'react'
import {
  useAccounts, useAddSettlement, useCloseMonth, useDeleteSettlement, useHouseholdExpenses, useMonthCloses,
  useReopenMonth, useSettlements,
} from '../data/finance'
import { useViewer } from '../data/viewer'
import { monthSummary, pendingBalance, settle, whoOwes, type SharedExpense } from '../domain/settlement'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { formatCents, parseBRLToCents } from '../lib/money'
import { monthLabel, monthOf, type YearMonth } from '../lib/months'
import { Money } from './Money'
import { Button, Field, Notice } from './ui'
import { useToast } from './Toast'

/** "Camila deve R$ 165,00 a você" / "Você deve R$ 40,00 a Camila" / "Ninguém deve nada". */
function OwesPhrase({ owed, a, b }: { owed: number; a: string; b: string }) {
  const { meId, nameOf } = useViewer()
  const w = whoOwes(owed, a, b, meId ?? '')
  if (!w) return <>Ninguém deve nada.</>
  const name = (id: string) => (id === meId ? 'você' : nameOf(id))
  const debtor = name(w.debtor)
  return (
    <>
      {debtor.charAt(0).toUpperCase() + debtor.slice(1)} deve <Money cents={w.cents} /> a {name(w.creditor)}.
    </>
  )
}

export function AcertoCasa({ month }: { month: YearMonth }) {
  const { meId, people, nameOf } = useViewer()
  const expenses = useHouseholdExpenses()
  const settlements = useSettlements()
  const closes = useMonthCloses()
  const closeMonth = useCloseMonth()
  const reopen = useReopenMonth()
  const delPix = useDeleteSettlement()
  const toast = useToast()
  const [showPix, setShowPix] = useState(false)
  // Hora em que a tela abriu (para saber se ainda dá para reabrir o mês no mesmo dia)
  const [openedAt] = useState(() => Date.now())

  const [pa, pb] = people
  if (!pa || !pb || !meId) return null
  const a = pa.id
  const b = pb.id

  const shared: SharedExpense[] = (expenses.data ?? []).map((e) => ({ date: e.date, paidBy: e.paid_by, cents: e.amount_cents }))
  const summary = monthSummary(shared, month, a, b)
  const closed = (closes.data ?? []).find((c) => c.month === month) ?? null
  const pending = pendingBalance(
    shared,
    (settlements.data ?? []).map((s) => ({ fromId: s.from_id, toId: s.to_id, cents: s.amount_cents })),
    (closes.data ?? []).map((c) => ({ month: c.month, paid: c.paid })),
    a, b,
  )
  const snapOwed = closed ? settle(closed.paid[a] ?? 0, closed.paid[b] ?? 0) : null
  const changedAfterClose = snapOwed !== null && snapOwed !== summary.owed
  const isPast = month < monthOf(todayInSaoPaulo())
  const canReopen = closed !== null && closed.closed_by === meId && openedAt - Date.parse(closed.closed_at) < 86_400_000
  const name = (id: string) => (id === meId ? 'você' : nameOf(id))

  async function onClose() {
    try {
      await closeMonth.mutateAsync(month)
      toast({ message: `${monthLabel(month)} fechado.` })
    } catch {
      toast({ message: 'Não foi possível fechar o mês.' })
    }
  }

  return (
    <section aria-labelledby="acerto" className="flex flex-col gap-3 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4">
      <h2 id="acerto" className="text-lg font-semibold">Acerto 50/50</h2>

      <div>
        <p className="text-sm text-muted">Neste mês ({monthLabel(month)})</p>
        <p className="font-medium"><OwesPhrase owed={summary.owed} a={a} b={b} /></p>
        <p className="text-sm text-muted">
          Conta: ({name(a)} pagou <Money cents={summary.paidA} /> − {name(b)} pagou <Money cents={summary.paidB} />) ÷ 2.
          Centavo ímpar fica com quem pagou mais.
        </p>
      </div>

      {closed ? (
        <Notice tone={changedAfterClose ? 'warn' : 'ok'}>
          <p>Mês fechado em {formatDateBR(closed.closed_at.slice(0, 10))} por {name(closed.closed_by)}. No fechamento: total <Money cents={closed.total_cents} />.</p>
          {changedAfterClose && snapOwed !== null && (
            <p>Houve mudança depois do fechamento. A diferença de <Money cents={Math.abs(summary.owed - snapOwed)} /> entra como <strong>ajuste</strong> no saldo pendente, sem reescrever o mês.</p>
          )}
          {canReopen && (
            <Button variant="ghost" className="mt-1" disabled={reopen.isPending}
              onClick={() => reopen.mutate(month, { onError: (e) => toast({ message: e.message }) })}>Reabrir (engano)</Button>
          )}
        </Notice>
      ) : isPast ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void onClose()} disabled={closeMonth.isPending}>Fechar {monthLabel(month)}</Button>
          <span className="text-sm text-muted">Guarda os valores do mês. Mudanças depois disso viram ajuste.</span>
        </div>
      ) : null}

      <div className="border-t border-line pt-3" role="group" aria-label="Saldo pendente">
        <p className="text-sm text-muted">Saldo pendente (todos os meses, já descontando os Pix)</p>
        <p className="text-xl font-semibold"><OwesPhrase owed={pending.total} a={a} b={b} /></p>
        <details className="mt-1 text-sm">
          <summary className="min-h-11 cursor-pointer py-2">Ver a conta</summary>
          <p className="mb-1 text-muted">Valores positivos: {name(b)} deve a {name(a)}. Negativos: o contrário.</p>
          <table className="w-full max-w-sm">
            <tbody className="divide-y divide-line">
              <tr><td className="py-1">Meses fechados</td><td className="text-right"><Money cents={pending.closed} signed /></td></tr>
              <tr><td className="py-1">Ajustes após fechamento</td><td className="text-right"><Money cents={pending.adjustments} signed /></td></tr>
              <tr><td className="py-1">Meses abertos</td><td className="text-right"><Money cents={pending.open} signed /></td></tr>
              <tr><td className="py-1">Pix de acerto</td><td className="text-right"><Money cents={pending.pix} signed /></td></tr>
              <tr className="font-semibold"><td className="py-1">Total</td><td className="text-right"><Money cents={pending.total} signed /></td></tr>
            </tbody>
          </table>
        </details>
        {!showPix && <Button className="mt-2" onClick={() => setShowPix(true)}>Registrar Pix de acerto</Button>}
        {showPix && <PixForm a={a} b={b} suggested={pending.total} onDone={() => setShowPix(false)} />}
      </div>

      {(settlements.data ?? []).length > 0 && (
        <div className="border-t border-line pt-3">
          <h3 className="mb-1 font-medium">Histórico de acertos</h3>
          <ul className="flex flex-col divide-y divide-line text-sm">
            {(settlements.data ?? []).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {formatDateBR(s.date)} · {name(s.from_id)} pagou <Money cents={s.amount_cents} /> a {name(s.to_id)}
                  {s.note ? ` · ${s.note}` : ''}
                </span>
                {s.created_by === meId && (
                  <Button variant="ghost" disabled={delPix.isPending} aria-label="Desfazer este acerto"
                    onClick={() => delPix.mutate(s.id, { onSuccess: () => toast({ message: 'Acerto desfeito.' }) })}>Desfazer</Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function PixForm({ a, b, suggested, onDone }: { a: string; b: string; suggested: number; onDone: () => void }) {
  const { meId, nameOf } = useViewer()
  const accounts = useAccounts(meId)
  const add = useAddSettlement()
  const toast = useToast()
  const other = meId === a ? b : a
  // Sentido sugerido: quem deve paga a quem tem a receber
  const [from, setFrom] = useState(suggested < 0 ? a : b)
  const [amount, setAmount] = useState(suggested === 0 ? '' : formatCents(Math.abs(suggested)).replace('R$', '').trim())
  const [date, setDate] = useState(todayInSaoPaulo())
  const [note, setNote] = useState('')
  const [accountId, setAccountId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const to = from === a ? b : a
  const name = (id: string) => (id === meId ? 'Eu' : nameOf(id))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const cents = parseBRLToCents(amount)
    if (cents === null || cents <= 0) return setError('Valor inválido. Exemplo: 165,00')
    try {
      await add.mutateAsync({
        from_id: from, to_id: to, amount_cents: cents, date, note: note.trim() || null,
        myAccountId: accountId || null, meIsPayer: from === meId,
      })
      toast({ message: 'Acerto registrado.' })
      onDone()
    } catch {
      setError('Não foi possível registrar.')
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="mt-2 flex flex-col gap-3 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-3">
      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="mb-1 text-sm font-medium">Quem pagou</legend>
        <div role="radiogroup" aria-label="Quem pagou" className="inline-flex w-fit rounded-3xl bg-card shadow-[var(--shadow-soft)]">
          {[meId ?? '', other].map((id) => (
            <button key={id} type="button" role="radio" aria-checked={from === id} onClick={() => setFrom(id)}
              className={`min-h-11 px-4 first:rounded-l-lg last:rounded-r-lg ${from === id ? 'bg-brand text-brand-ink' : ''}`}>
              {name(id)} pagou
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="Valor" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00"
        {...(suggested !== 0 ? { hint: 'Já vem com o saldo pendente. Pode ser um valor parcial.' } : {})} error={error} />
      <Field label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <Field label="Observação (opcional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Registrar também na minha conta (opcional)</span>
        <select className="min-h-11 rounded-xl border border-line bg-card px-3" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Não, só o acerto</option>
          {(accounts.data ?? []).filter((x) => !x.archived).map((x) => <option key={x.id} value={x.id}>{x.nickname}</option>)}
        </select>
        <span className="text-sm text-muted">Entra como “Pix de acerto” na sua conta: não é gasto nem receita, só acerta o saldo bancário. O outro não vê sua conta.</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={add.isPending}>Registrar</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  )
}
