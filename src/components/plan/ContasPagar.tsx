import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { displayName } from '../../domain/cleanName'
import { CategoryOptions } from '../CategorySelect'
import { toTx, useBillPayments, useBills, useCards, useCategories, useTransactions, useWriteBill, type BillRow } from '../../data/finance'
import { useHomePrefs } from '../../data/homePrefs'
import { notBillCategories, suggestBills, type BillSuggestion } from '../../domain/billSuggest'
import { dayIn } from '../../domain/incomePlans'
import { useViewer } from '../../data/viewer'
import { billState, buildIcs, monthGrid, occurrences, openOccurrences, type Bill, type BillOccurrence } from '../../domain/planning'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { TwoCol } from '../layout/TwoCol'
import { Badge, Panel, Tile, panel } from './parts'
import { Money } from '../Money'
import { useToast } from '../Toast'
import { Button, Esqueleto, Field, Info, Notice, Vazio } from '../ui'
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

const addDays = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10)
const lastOfMonth = (today: string) => dayIn(monthOf(today), 31)
/** Até onde a lista de "em aberto" vai: o fim do mês, ou 7 dias para frente se o mês acaba antes. */
const horizon = (today: string) => { const a = lastOfMonth(today); const b = addDays(today, 7); return a > b ? a : b }

/** Número no selo da aba: atrasadas + as que vencem hoje (minhas ou da Casa, conforme a visão). */
export function useContasBadge(scope: PlanScope): number {
  const { rows, paidKeys } = useMyBills()
  const today = todayInSaoPaulo()
  return openOccurrences(rows.filter((b) => b.scope === scope).map(toBill), paidKeys, today, today).length
}

const WEEK = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']
const WEEK_FULL = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

/** Calendário pequeno do mês: bolinha vermelha = atrasada, laranja = vence hoje, azul = em aberto. Clicar no dia filtra a lista. */
function Calendario({ today, open, day, onDay }: { today: string; open: BillOccurrence[]; day: string | null; onDay: (d: string | null) => void }) {
  const month = monthOf(today)
  const byDay = new Map<string, BillOccurrence[]>()
  for (const o of open) if (monthOf(o.due) === month) byDay.set(o.due, [...(byDay.get(o.due) ?? []), o])
  const dot = (d: string) => {
    const list = byDay.get(d)
    if (!list) return null
    return list.some((o) => o.state === 'overdue') ? 'bg-bad' : list.some((o) => o.state === 'today') ? 'bg-warn' : 'bg-brand'
  }
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full table-fixed text-center text-sm">
        <caption className="pb-2 text-left font-semibold">{monthLabel(month)}</caption>
        <thead>
          <tr>{WEEK.map((w, i) => <th key={i} scope="col" className="pb-1 text-xs font-semibold text-muted"><abbr title={WEEK_FULL[i]} className="no-underline">{w}</abbr></th>)}</tr>
        </thead>
        <tbody>
          {monthGrid(month).map((week, i) => (
            <tr key={i}>
              {week.map((d, j) => {
                if (d === null) return <td key={j} />
                const n = byDay.get(d)?.length ?? 0
                const color = dot(d)
                const chosen = day === d
                const label = `${Number(d.slice(8))} de ${monthLabel(month).toLowerCase()}${n ? `: ${n} ${n === 1 ? 'conta' : 'contas'} em aberto` : ''}${d === today ? ', hoje' : ''}`
                return (
                  <td key={j} className="p-0.5">
                    <button type="button" aria-pressed={chosen} aria-label={label} disabled={n === 0 && !chosen}
                      onClick={() => onDay(chosen ? null : d)}
                      className={`relative flex h-10 w-full flex-col items-center justify-center rounded-xl text-sm ${chosen ? 'bg-brand text-brand-ink' : d === today ? 'font-bold ring-2 ring-brand' : ''} ${n === 0 ? 'text-muted' : 'font-semibold hover:bg-card2'}`}>
                      <span className="num">{Number(d.slice(8))}</span>
                      {color && <span aria-hidden="true" className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${chosen ? 'bg-brand-ink' : color}`} />}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-bad" />Atrasada</span>
        <span className="flex items-center gap-1"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-warn" />Vence hoje</span>
        <span className="flex items-center gap-1"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand" />Em aberto</span>
      </p>
    </div>
  )
}

export function ContasPagar({ scope, onSummary }: { scope: PlanScope; onSummary: (s: string) => void }) {
  const { meId, nameOf } = useViewer()
  const { rows, paidKeys, payments, loading } = useMyBills()
  const write = useWriteBill()
  const toast = useToast()
  const today = todayInSaoPaulo()
  const [editing, setEditing] = useState<BillRow | 'new' | null>(null)
  /** Conta criada a partir de uma sugestão do extrato */
  const [prefill, setPrefill] = useState<BillSuggestion | null>(null)
  const [day, setDay] = useState<string | null>(null)
  const txs = useTransactions(scope === 'personal' ? meId : null)
  const cards = useCards(meId)
  const prefs = useHomePrefs()
  const categories = useCategories()
  const visible = rows.filter((b) => b.scope === scope)
  const byId = new Map(visible.map((b) => [b.id, b]))
  const cardName = new Map((cards.data ?? []).map((c) => [c.id, c.nickname]))

  const open = openOccurrences(visible.map(toBill), paidKeys, today, horizon(today))
  const paidThisMonth = payments.filter((p) => byId.has(p.bill_id) && monthOf(p.paid_on) === monthOf(today))
  const active = visible.filter((b) => !b.archived)
  const week = addDays(today, 7)
  const shown = day ? open.filter((o) => o.due === day) : open
  const groups = [
    { id: 'atrasadas', title: 'Atrasadas', items: shown.filter((o) => o.due < today) },
    { id: 'proximos-7', title: 'Próximos 7 dias', items: shown.filter((o) => o.due >= today && o.due <= week) },
    { id: 'fim-do-mes', title: 'Até o fim do mês', items: shown.filter((o) => o.due > week) },
  ].filter((g) => g.items.length > 0)
  const openTotal = open.reduce((t, o) => t + o.amountCents, 0)
  const lateCount = open.filter((o) => o.due < today).length
  const paidTotal = paidThisMonth.reduce((t, p) => t + p.amount_cents, 0)
  const monthName = monthLabel(monthOf(today)).split(' ')[0]?.toLowerCase() ?? ''

  useEffect(() => {
    if (loading) return
    onSummary(active.length === 0 ? 'Nenhuma conta cadastrada'
      : `${formatCents(openTotal)} em aberto${lateCount ? ` · ${lateCount} ${lateCount === 1 ? 'atrasada' : 'atrasadas'}` : ''}`)
  }, [loading, active.length, openTotal, lateCount, onSummary])

  function pay(b: BillRow, due: string) {
    write.mutate({ table: 'bill_payments', kind: 'insert', values: { bill_id: b.id, due_date: due, paid_on: today, amount_cents: b.amount_cents } }, {
      onSuccess: () => toast({ message: `${b.description} marcada como paga.` }),
      onError: () => toast({ message: 'Não foi possível salvar.' }),
    })
  }

  function downloadIcs() {
    const ics = buildIcs(active.map((b) => ({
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

  if (loading) return <Esqueleto linhas={4} texto="Carregando contas…" />

  const paidWith = (b: BillRow) => scope === 'household'
    ? b.payer_id ? `costuma pagar: ${b.payer_id === meId ? 'você' : nameOf(b.payer_id)}` : 'quem pagar'
    : b.card_id ? cardName.get(b.card_id) ?? 'cartão' : 'conta'
  const grid = 'xl:grid xl:grid-cols-[4rem_minmax(0,1fr)_9rem_7rem_7rem_7.5rem] xl:items-center xl:gap-3'

  const main = (
    <>
      {editing && (
        <BillForm scope={scope} initial={editing === 'new' ? null : editing} prefill={editing === 'new' ? prefill : null}
          onDone={() => { setEditing(null); setPrefill(null) }} onSaved={() => { if (editing === 'new' && prefill) prefs.dismiss(prefill.key) }} />
      )}
      {day && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Mostrando só o dia <strong>{formatDateBR(day)}</strong>.
          <Button variant="ghost" onClick={() => setDay(null)}>Mostrar todos os dias</Button>
        </p>
      )}
      {open.length === 0 ? <Notice tone="ok">Nada a pagar até o fim do mês.</Notice> : (
        <section aria-labelledby="em-aberto" className={panel}>
          <h2 id="em-aberto" className="font-bold">Em aberto</h2>
          <div aria-hidden="true" className={`hidden border-b border-line pb-2 text-xs font-semibold text-muted ${grid}`}>
            <span>Vence</span><span>Conta</span><span>Paga com</span><span>Situação</span><span className="text-right">Valor</span><span />
          </div>
          {groups.map((g) => (
            <section key={g.id} aria-labelledby={`grupo-${g.id}`} className="flex flex-col">
              <h3 id={`grupo-${g.id}`} className={`flex justify-between gap-2 border-b border-line py-2 text-sm font-bold ${g.id === 'atrasadas' ? 'text-bad' : ''}`}>
                <span>{g.title} · {g.items.length}</span><Money cents={g.items.reduce((t, o) => t + o.amountCents, 0)} />
              </h3>
              <ul className="flex flex-col divide-y divide-line">
                {g.items.map((o) => {
                  const b = byId.get(o.billId)
                  if (!b) return null
                  return (
                    <li key={`${o.billId}|${o.due}`} className="py-3">
                      {/* Celular: nome e valor em cima; vencimento, como paga e situação embaixo */}
                      <div className="flex flex-col gap-2 xl:hidden">
                        <div className="flex items-start justify-between gap-3">
                          <span className="flex min-w-0 flex-wrap items-center gap-2 font-semibold">{b.description}{b.scope === 'household' && <Badge tone="info">Casa</Badge>}</span>
                          <span className="shrink-0 font-semibold">{b.estimated && <span className="text-sm text-muted">~</span>}<Money cents={b.amount_cents} /></span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex flex-wrap items-center gap-2 text-sm text-muted"><StateBadge state={billState(o.due, false, today)} />vence {formatDateBR(o.due).slice(0, 5)} · {paidWith(b)}</span>
                          <Button disabled={write.isPending} onClick={() => pay(b, o.due)}>✓ Paguei<span className="sr-only">: {b.description}, vence {formatDateBR(o.due)}</span></Button>
                        </div>
                      </div>
                      <div className={`hidden ${grid}`}>
                        <span className="num text-sm text-muted">{formatDateBR(o.due).slice(0, 5)}</span>
                        <span className="flex min-w-0 items-center gap-2"><span className="truncate font-semibold">{b.description}</span>{b.scope === 'household' && <Badge tone="info">Casa</Badge>}</span>
                        <span className="truncate text-sm text-muted">{paidWith(b)}</span>
                        <span><StateBadge state={billState(o.due, false, today)} /></span>
                        <span className="text-right font-semibold">{b.estimated && <span className="text-sm text-muted">~</span>}<Money cents={b.amount_cents} /></span>
                        <Button className="w-fit justify-self-end" disabled={write.isPending} onClick={() => pay(b, o.due)}>✓ Paguei<span className="sr-only">: {b.description}, vence {formatDateBR(o.due)}</span></Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {shown.length === 0 && <p className="text-sm text-muted">Nenhuma conta em aberto neste dia.</p>}
        </section>
      )}

      {paidThisMonth.length > 0 && (
        <section aria-labelledby="pagas" className={panel}>
          <h2 id="pagas" className="flex justify-between gap-2 font-bold"><span>Pagas em {monthName} · {paidThisMonth.length}</span><Money cents={paidTotal} /></h2>
          <ul className="flex flex-col divide-y divide-line">
            {paidThisMonth.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0"><StateBadge state="paid" /> <strong>{byId.get(p.bill_id)?.description}</strong> · venc. {formatDateBR(p.due_date)} · paga em {formatDateBR(p.paid_on)}</span>
                <span className="flex items-center gap-2"><Money cents={p.amount_cents} />
                  <Button variant="ghost" onClick={() => write.mutate({ table: 'bill_payments', kind: 'delete', id: p.id }, { onSuccess: () => toast({ message: 'Pagamento desfeito.' }) })}>
                    Desfazer<span className="sr-only">: {byId.get(p.bill_id)?.description}</span>
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {suggestions.length > 0 && (
        <section aria-labelledby="sug-contas" className="flex flex-col gap-3 rounded-3xl bg-card2 p-4">
          <h2 id="sug-contas" className="text-lg font-bold">Encontramos contas que se repetem</h2>
          <p className="text-sm text-muted">Saíram da sua conta em meses diferentes. Cadastre para lembrar do vencimento e entrar no saldo previsto.</p>
          <ul className="flex flex-col gap-2">
            {suggestions.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card p-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{displayName(s.description)}</p>
                  <p className="text-sm text-muted">Perto do dia {s.day} · {s.estimated && '~'}<Money cents={s.amountCents} /></p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" aria-label={`Criar conta ${displayName(s.description)}`} onClick={() => { setPrefill(s); setEditing('new') }}>Criar conta</Button>
                  <Button type="button" variant="secondary" aria-label={`Agora não: ${displayName(s.description)}`} onClick={() => prefs.dismiss(s.key)}>Agora não</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="cadastro-contas" className={panel}>
        <h2 id="cadastro-contas" className="font-bold">Contas cadastradas · {active.length}</h2>
        {active.length === 0 && <Vazio icon="receipt">Nenhuma ainda. Cadastre aluguel, luz, internet, escola, assinaturas…</Vazio>}
        <ul className="flex flex-col divide-y divide-line text-sm">
          {active.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
              <span className="min-w-0">
                <strong>{b.description}</strong> · {b.estimated ? 'cerca de ' : ''}<Money cents={b.amount_cents} /> ·{' '}
                {b.recurrence === 'monthly' ? `todo dia ${Number(b.first_due.slice(8))}` : b.recurrence === 'yearly' ? `todo ano em ${formatDateBR(b.first_due).slice(0, 5)}` : `uma vez, ${formatDateBR(b.first_due)}`}
                {b.end_date && ` até ${formatDateBR(b.end_date)}`}
              </span>
              <span className="flex gap-1">
                <Button variant="ghost" onClick={() => setEditing(b)}>Editar<span className="sr-only"> {b.description}</span></Button>
                <Button variant="ghost" onClick={() => write.mutate({ table: 'bills', kind: 'update', id: b.id, values: { archived: true } }, {
                  onSuccess: () => toast({ message: 'Conta arquivada.', actionLabel: 'Desfazer', onAction: () => write.mutate({ table: 'bills', kind: 'update', id: b.id, values: { archived: false } }) }),
                })}>Arquivar<span className="sr-only"> {b.description}</span></Button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )

  const side = (
    <>
      <Panel id="contas-resumo" title="Resumo das contas" icon="calendar">
        <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
          <Tile label="Em aberto"><Money cents={openTotal} /></Tile>
          <Tile label="Pagas no mês" tone="ok"><Money cents={paidTotal} /></Tile>
          <Tile label="Atrasadas" tone={lateCount > 0 ? 'bad' : undefined}>{lateCount}</Tile>
          <Tile label="Cadastradas">{active.length}</Tile>
        </dl>
        <Calendario today={today} open={open} day={day} onDay={setDay} />
        <p className="text-xs text-muted">Contas que você pagou no cartão entram na fatura e não somam de novo no saldo. “✓ Paguei” só marca a conta: o gasto vem do extrato.</p>
        <div className="flex flex-wrap gap-2">
          {!editing && <Button onClick={() => setEditing('new')}>+ Nova conta</Button>}
          {active.length > 0 && <Button variant="secondary" onClick={downloadIcs}>Exportar para o calendário (.ics)</Button>}
        </div>
        <Info sobre="do arquivo .ics">
          O arquivo .ics cria os vencimentos no calendário do celular com alerta na véspera, às 9h. Abra o arquivo baixado e confirme a importação.
          Se mudar uma conta, exporte de novo (a mesma conta é atualizada, não duplicada, na maioria dos calendários).
        </Info>
      </Panel>
    </>
  )

  return <TwoCol main={main} side={side} sideLabel="Resumo e calendário das contas" />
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
