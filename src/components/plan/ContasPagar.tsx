import { useMemo, useState, type FormEvent } from 'react'
import { CategoryOptions } from '../CategorySelect'
import { toTx, useBillPayments, useBills, useCards, useCategories, useTransactions, useWriteBill, type BillRow } from '../../data/finance'
import { useHomePrefs } from '../../data/homePrefs'
import { notBillCategories, suggestBills, type BillSuggestion } from '../../domain/billSuggest'
import { dayIn } from '../../domain/incomePlans'
import { useViewer } from '../../data/viewer'
import { billState, buildIcs, occurrences, openOccurrences, type Bill } from '../../domain/planning'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { monthOf, shiftMonth } from '../../lib/months'
import { Money } from '../Money'
import { useToast } from '../Toast'
import { Button, Field, Notice } from '../ui'
import { selectClass, type PlanScope } from './common'

export const toBill = (b: BillRow): Bill => ({
  id: b.id, firstDue: b.first_due, recurrence: b.recurrence, endDate: b.end_date, amountCents: b.amount_cents,
  onCard: b.card_id !== null, archived: b.archived,
})

/** Contas que dizem respeito a mim: as minhas pessoais e as da Casa. */
export function useMyBills() {
  const { meId } = useViewer()
  const bills = useBills()
  const payments = useBillPayments()
  return useMemo(() => {
    const rows = (bills.data ?? []).filter((b) => b.scope === 'household' || b.owner_id === meId)
    const paidKeys = new Set((payments.data ?? []).map((p) => `${p.bill_id}|${p.due_date}`))
    return { rows, paidKeys, payments: payments.data ?? [], loading: bills.isPending || payments.isPending }
  }, [bills.data, bills.isPending, payments.data, payments.isPending, meId])
}

const STATE_LABEL = { overdue: 'Atrasada', today: 'Vence hoje', upcoming: 'A vencer', paid: 'Paga' } as const
const STATE_CLASS = { overdue: 'bg-bad/15 text-bad', today: 'bg-warn/15 text-warn', upcoming: 'bg-line text-ink', paid: 'bg-ok/15 text-ok' } as const

export function StateBadge({ state }: { state: keyof typeof STATE_LABEL }) {
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATE_CLASS[state]}`}>{STATE_LABEL[state]}</span>
}

export function ContasPagar({ scope }: { scope: PlanScope }) {
  const { meId, nameOf } = useViewer()
  const { rows, paidKeys, payments, loading } = useMyBills()
  const write = useWriteBill()
  const toast = useToast()
  const today = todayInSaoPaulo()
  const [editing, setEditing] = useState<BillRow | 'new' | null>(null)
  /** Conta criada a partir de uma sugestão do extrato */
  const [prefill, setPrefill] = useState<BillSuggestion | null>(null)
  const txs = useTransactions(scope === 'personal' ? meId : null)
  const prefs = useHomePrefs()
  const categories = useCategories()
  const [paying, setPaying] = useState<string | null>(null)
  const visible = rows.filter((b) => b.scope === scope)
  const byId = new Map(visible.map((b) => [b.id, b]))

  // Em aberto (atrasadas + até o fim do mês que vem) e pagas neste mês
  const open = openOccurrences(visible.map(toBill), paidKeys, today, lastOfNextMonth(today))
  const paidThisMonth = payments.filter((p) => byId.has(p.bill_id) && monthOf(p.paid_on) === monthOf(today))

  function downloadIcs() {
    const ics = buildIcs(visible.filter((b) => !b.archived).map((b) => ({
      id: b.id, description: b.description, firstDue: b.first_due, recurrence: b.recurrence, endDate: b.end_date,
      amountText: `${b.estimated ? '~' : ''}${formatCents(b.amount_cents)}`,
    })), new Date())
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = scope === 'household' ? 'contas-da-casa.ics' : 'minhas-contas.ics'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // Contas que se repetem no extrato (só na visão Meu): sugeridas para cadastrar
  const suggestions = scope === 'personal' && !editing
    ? suggestBills((txs.data ?? []).map(toTx), rows.filter((b) => b.scope === 'personal'), prefs.dismissed, today, notBillCategories(categories.data ?? [])).slice(0, 5) : []

  if (loading) return <p>Carregando…</p>

  return (
    <div className="flex flex-col gap-4">
      {suggestions.length > 0 && (
        <section aria-labelledby="sug-contas" className="flex flex-col gap-3 rounded-3xl bg-card2 p-4">
          <h3 id="sug-contas" className="text-lg font-bold">Encontramos contas que se repetem</h3>
          <p className="text-sm text-muted">Saíram da sua conta em meses diferentes. Cadastre para lembrar do vencimento e entrar no saldo previsto.</p>
          <ul className="flex flex-col gap-2">
            {suggestions.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card p-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.description}</p>
                  <p className="text-sm text-muted">Perto do dia {s.day} · {s.estimated && '~'}<Money cents={s.amountCents} /></p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" aria-label={`Criar conta ${s.description}`} onClick={() => { setPrefill(s); setEditing('new') }}>Criar conta</Button>
                  <Button type="button" variant="secondary" aria-label={`Agora não: ${s.description}`} onClick={() => prefs.dismiss(s.key)}>Agora não</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="em-aberto">
        <h3 id="em-aberto" className="mb-2 font-semibold">Em aberto</h3>
        {open.length === 0 ? <Notice tone="ok">Nada a pagar até o fim do mês que vem.</Notice> : (
          <ul className="flex flex-col divide-y divide-line rounded-3xl bg-card shadow-[var(--shadow-soft)]">
            {open.map((o) => {
              const b = byId.get(o.billId)
              if (!b) return null
              const key = `${o.billId}|${o.due}`
              return (
                <li key={key} className="flex flex-col gap-2 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium">{b.description}</span>
                      <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
                        <StateBadge state={billState(o.due, false, today)} /> vence {formatDateBR(o.due)}
                        {b.card_id && ' · no cartão'}
                        {b.payer_id && ` · costuma pagar: ${b.payer_id === meId ? 'você' : nameOf(b.payer_id)}`}
                      </span>
                    </span>
                    <span className="shrink-0 text-right font-medium">{b.estimated && <span className="text-sm text-muted">~</span>}<Money cents={b.amount_cents} /></span>
                  </div>
                  {paying === key ? (
                    <PayForm bill={b} due={o.due} onDone={() => setPaying(null)} />
                  ) : (
                    <Button variant="secondary" className="w-fit" onClick={() => setPaying(key)}>Marcar como paga</Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {paidThisMonth.length > 0 && (
        <section aria-labelledby="pagas">
          <h3 id="pagas" className="mb-2 font-semibold">Pagas neste mês</h3>
          <ul className="flex flex-col divide-y divide-line rounded-3xl bg-card shadow-[var(--shadow-soft)]">
            {paidThisMonth.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                <span><StateBadge state="paid" /> {byId.get(p.bill_id)?.description} · venc. {formatDateBR(p.due_date)} · paga em {formatDateBR(p.paid_on)}</span>
                <span className="flex items-center gap-2"><Money cents={p.amount_cents} />
                  <Button variant="ghost" onClick={() => write.mutate({ table: 'bill_payments', kind: 'delete', id: p.id }, { onSuccess: () => toast({ message: 'Pagamento desfeito.' }) })}>Desfazer</Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="cadastro-contas" className="flex flex-col gap-2">
        <h3 id="cadastro-contas" className="font-semibold">Contas cadastradas</h3>
        {visible.filter((b) => !b.archived).length === 0 && <p className="text-sm text-muted">Nenhuma ainda. Cadastre aluguel, luz, internet, escola, assinaturas…</p>}
        <ul className="flex flex-col gap-1 text-sm">
          {visible.filter((b) => !b.archived).map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>{b.description}</strong> · {b.estimated ? 'cerca de ' : ''}<Money cents={b.amount_cents} /> ·{' '}
                {b.recurrence === 'monthly' ? `todo dia ${Number(b.first_due.slice(8))}` : b.recurrence === 'yearly' ? `todo ano em ${formatDateBR(b.first_due).slice(0, 5)}` : `uma vez, ${formatDateBR(b.first_due)}`}
                {b.end_date && ` até ${formatDateBR(b.end_date)}`}
              </span>
              <span className="flex gap-1">
                <Button variant="ghost" onClick={() => setEditing(b)}>Editar</Button>
                <Button variant="ghost" onClick={() => write.mutate({ table: 'bills', kind: 'update', id: b.id, values: { archived: true } }, {
                  onSuccess: () => toast({ message: 'Conta arquivada.', actionLabel: 'Desfazer', onAction: () => write.mutate({ table: 'bills', kind: 'update', id: b.id, values: { archived: false } }) }),
                })}>Arquivar</Button>
              </span>
            </li>
          ))}
        </ul>
        {editing ? (
          <BillForm scope={scope} initial={editing === 'new' ? null : editing} prefill={editing === 'new' ? prefill : null}
            onDone={() => { setEditing(null); setPrefill(null) }} onSaved={() => { if (editing === 'new' && prefill) prefs.dismiss(prefill.key) }} />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setEditing('new')}>+ Nova conta a pagar</Button>
            {visible.some((b) => !b.archived) && <Button variant="secondary" onClick={downloadIcs}>Exportar para o calendário (.ics)</Button>}
          </div>
        )}
        <p className="text-sm text-muted">
          O arquivo .ics cria os vencimentos no calendário do celular com alerta na véspera, às 9h. Abra o arquivo baixado e confirme a importação.
          Se mudar uma conta, exporte de novo (a mesma conta é atualizada, não duplicada, na maioria dos calendários).
        </p>
      </section>
    </div>
  )
}

function lastOfNextMonth(today: string): string {
  const ym = shiftMonth(monthOf(today), 1)
  const [y, m] = ym.split('-').map(Number) as [number, number]
  return `${ym}-${new Date(Date.UTC(y, m, 0)).getUTCDate().toString().padStart(2, '0')}`
}

function PayForm({ bill, due, onDone }: { bill: BillRow; due: string; onDone: () => void }) {
  const write = useWriteBill()
  const toast = useToast()
  const [amount, setAmount] = useState(formatCents(bill.amount_cents).replace('R$', '').trim())
  const [date, setDate] = useState(todayInSaoPaulo())
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseBRLToCents(amount)
    if (cents === null || cents <= 0) return setError('Valor inválido.')
    try {
      await write.mutateAsync({ table: 'bill_payments', kind: 'insert', values: { bill_id: bill.id, due_date: due, paid_on: date, amount_cents: cents } })
      toast({ message: 'Marcada como paga.' })
      onDone()
    } catch {
      setError('Não foi possível salvar.')
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <Field label="Valor pago" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} error={error} />
      <Field label="Pago em" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <div className="flex gap-2">
        <Button type="submit" disabled={write.isPending}>Confirmar</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
      <p className="text-sm text-muted sm:hidden">Isto só marca a conta. O gasto em si vem do extrato ou do lançamento.</p>
    </form>
  )
}

/** Próxima data (hoje ou depois) que cai neste dia do mês. */
function nextOnDay(day: number, today: string): string {
  const here = dayIn(monthOf(today), day)
  return here >= today ? here : dayIn(shiftMonth(monthOf(today), 1), day)
}

/** Formulário da conta a pagar (também usado em Lançamentos › Recorrentes, "Virar conta fixa"). */
export function BillForm({ scope, initial, prefill = null, onDone, onSaved }: {
  scope: PlanScope; initial: BillRow | null; prefill?: (BillSuggestion & { cardId?: string | null }) | null; onDone: () => void; onSaved?: () => void
}) {
  const { meId, people } = useViewer()
  const cards = useCards(meId)
  const categories = useCategories()
  const write = useWriteBill()
  const toast = useToast()
  const [description, setDescription] = useState(initial?.description ?? prefill?.description ?? '')
  const startCents = initial?.amount_cents ?? prefill?.amountCents
  const [amount, setAmount] = useState(startCents !== undefined ? formatCents(startCents).replace('R$', '').trim() : '')
  const [estimated, setEstimated] = useState(initial?.estimated ?? prefill?.estimated ?? false)
  const [firstDue, setFirstDue] = useState(initial?.first_due ?? (prefill ? nextOnDay(prefill.day, todayInSaoPaulo()) : todayInSaoPaulo()))
  const [recurrence, setRecurrence] = useState<BillRow['recurrence']>(initial?.recurrence ?? 'monthly')
  const [endDate, setEndDate] = useState(initial?.end_date ?? '')
  const [category, setCategory] = useState(initial?.category_id ?? prefill?.categoryId ?? '')
  const [card, setCard] = useState(initial?.card_id ?? prefill?.cardId ?? '')
  const [payer, setPayer] = useState(initial?.payer_id ?? (scope === 'household' ? meId ?? '' : ''))
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseBRLToCents(amount)
    if (!description.trim()) return setError('Dê um nome para a conta.')
    if (cents === null || cents <= 0) return setError('Valor inválido. Exemplo: 200,00')
    if (endDate && endDate < firstDue) return setError('O fim precisa ser depois do primeiro vencimento.')
    const values = {
      description: description.trim(), amount_cents: cents, estimated, first_due: firstDue, recurrence,
      end_date: recurrence === 'none' ? null : endDate || null, category_id: category || null,
      ...(scope === 'personal' ? { card_id: card || null } : { payer_id: payer || null }),
    }
    try {
      if (initial) await write.mutateAsync({ table: 'bills', kind: 'update', id: initial.id, values })
      else await write.mutateAsync({ table: 'bills', kind: 'insert', values: { ...values, scope } })
      toast({ message: initial ? 'Conta atualizada.' : 'Conta cadastrada.' })
      onSaved?.()
      onDone()
    } catch {
      setError('Não foi possível salvar.')
    }
  }

  const next = occurrences({ id: 'x', firstDue, recurrence, endDate: endDate || null, amountCents: 0, onCard: false, archived: false }, todayInSaoPaulo(), '2100-01-01')[0]

  return (
    <form onSubmit={(e) => void submit(e)} className="flex min-w-0 flex-col gap-3 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4">
      <Field label="Nome" value={description} maxLength={80} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Aluguel" />
      <Field label="Valor" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-5" checked={estimated} onChange={(e) => setEstimated(e.target.checked)} />
        Valor estimado (muda todo mês, como a luz)
      </label>
      <Field label="Vencimento" type="date" value={firstDue} onChange={(e) => setFirstDue(e.target.value)} />
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Repete</span>
        <select className={selectClass} value={recurrence} onChange={(e) => setRecurrence(e.target.value as BillRow['recurrence'])}>
          <option value="monthly">Todo mês</option>
          <option value="yearly">Todo ano</option>
          <option value="none">Não repete</option>
        </select>
      </label>
      {recurrence !== 'none' && <Field label="Termina em (opcional)" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />}
      {next && <p className="text-sm text-muted">Próximo vencimento: {formatDateBR(next)}</p>}
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Categoria (opcional)</span>
        <select className={selectClass} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">—</option>
          <CategoryOptions categories={categories.data ?? []} kind="expense" />
        </select>
      </label>
      {scope === 'personal' ? (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Paga no cartão? (opcional)</span>
          <select className={selectClass} value={card} onChange={(e) => setCard(e.target.value)}>
            <option value="">Não, sai da conta</option>
            {(cards.data ?? []).filter((c) => !c.archived).map((c) => <option key={c.id} value={c.id}>{c.nickname}</option>)}
          </select>
          <span className="text-sm text-muted">No cartão ela já entra na fatura, então não é descontada de novo do disponível.</span>
        </label>
      ) : (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Quem costuma pagar</span>
          <select className={selectClass} value={payer} onChange={(e) => setPayer(e.target.value)}>
            <option value="">Varia</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.id === meId ? 'Eu' : p.name}</option>)}
          </select>
          <span className="text-sm text-muted">É descontada do “disponível de verdade” de quem costuma pagar.</span>
        </label>
      )}
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={write.isPending}>Salvar</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  )
}
