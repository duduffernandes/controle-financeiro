import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toTx, useCards, useTransactions, type CardRow } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { bestPurchaseDay, cardOverview, simulatePurchase, type CardOverview } from '../../domain/cardView'
import { futureInstallments, installmentEndings, type Invoice } from '../../domain/planning'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { parseBRLToCents } from '../../lib/money'
import { monthLabel, monthOf, shiftMonth, type YearMonth } from '../../lib/months'
import { Delta } from '../charts'
import { Money } from '../Money'
import { Button, Field, Notice } from '../ui'
import { Progress } from './common'

const INVOICE_LABEL: Record<Invoice['state'], string> = { open: 'Aberta', closed: 'Fechada, a pagar', paid: 'Paga', future: 'Futura' }
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
/** "fev/27" */
const short = (m: YearMonth) => `${MES[Number(m.slice(5, 7)) - 1] ?? ''}/${m.slice(2, 4)}`

export function Parcelas() {
  const { meId } = useViewer()
  const txs = useTransactions(meId)
  const cards = useCards(meId)
  const [params, setParams] = useSearchParams()
  const today = todayInSaoPaulo()
  const all = useMemo(() => (txs.data ?? []).map(toTx), [txs.data])
  const active = useMemo(() => (cards.data ?? []).filter((c) => !c.archived), [cards.data])
  const overviews = useMemo(() => active.map((c) => ({
    card: c,
    o: cardOverview(all, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day, limitCents: c.credit_limit_cents }, today),
  })), [active, all, today])
  // Parcelas fora do cartão (carnê, boleto ou débito na conta): pelo mês do lançamento
  const others = useMemo(() => futureInstallments(all.filter((t) => t.cardId === null), today), [all, today])
  const chosen = params.get('cartao')
  const selected = overviews.filter((x) => chosen === null || x.card.id === chosen)

  if (txs.isPending || cards.isPending) return <p>Carregando…</p>
  if (active.length === 0) {
    return <Notice>Nenhum cartão cadastrado. <Link to="/contas" className="underline">Cadastrar um cartão</Link></Notice>
  }

  return (
    <div className="flex flex-col gap-6">
      <div role="radiogroup" aria-label="Cartão" className="flex flex-wrap gap-2">
        {[{ id: null as string | null, nickname: 'Todos' }, ...active].map((c) => (
          <button key={c.id ?? 'todos'} type="button" role="radio" aria-checked={chosen === c.id}
            onClick={() => { const n = new URLSearchParams(params); if (c.id) n.set('cartao', c.id); else n.delete('cartao'); setParams(n, { replace: true }) }}
            className={`min-h-11 rounded-full border px-4 text-sm font-medium ${chosen === c.id ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card'}`}>{c.nickname}</button>
        ))}
      </div>

      {chosen === null && active.length > 1 && <Resumo overviews={overviews} />}

      {selected.map(({ card, o }) => <CardBlock key={card.id} card={card} o={o} today={today} />)}

      {chosen === null && others.plans.length > 0 && (
        <section aria-labelledby="outras-parcelas" className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
          <h3 id="outras-parcelas" className="font-semibold">Outras parcelas (fora do cartão)</h3>
          <ul className="flex flex-col divide-y divide-line text-sm">
            {others.plans.map((p) => (
              <li key={p.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block font-medium">{p.description}</span>
                  <span className="text-muted">faltam {p.remaining} de {p.total} · termina em {monthLabel(p.lastMonth).toLowerCase()}</span>
                </span>
                <span className="whitespace-nowrap"><Money cents={p.amountCents} />/mês</span>
              </li>
            ))}
          </ul>
          {installmentEndings(others.plans, today).length > 0 && (
            <p className="text-sm text-muted">Terminam nos próximos 6 meses: {installmentEndings(others.plans, today).map((e) => monthLabel(e.month).toLowerCase()).join(', ')}.</p>
          )}
        </section>
      )}
    </div>
  )
}

function Resumo({ overviews }: { overviews: { card: CardRow; o: CardOverview }[] }) {
  return (
    <section aria-labelledby="resumo-cartoes" className="flex flex-col gap-2">
      <h3 id="resumo-cartoes" className="font-semibold">Resumo dos cartões</h3>
      <ul className="flex flex-col divide-y divide-line rounded-3xl bg-card text-sm shadow-[var(--shadow-soft)]">
        {overviews.map(({ card, o }) => {
          const closed = o.invoices.filter((i) => i.state === 'closed').reduce((s, i) => s + i.total - i.paid, 0)
          return (
            <li key={card.id} className="flex flex-col gap-1 px-4 py-3">
              <p className="font-medium">{card.nickname}</p>
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-muted">
                <span>Fatura aberta <Money cents={o.openExpectedCents} className="font-semibold text-ink" /></span>
                {closed > 0 && <span className="text-warn">Fechadas a pagar <Money cents={closed} className="font-semibold" /></span>}
                <span>Parcelas futuras <Money cents={o.installmentsLeftCents} className="font-semibold text-ink" /></span>
                {o.limit && <span>Limite disponível <Money cents={o.limit.available} className={`font-semibold ${o.limit.available < 0 ? 'text-bad' : 'text-ink'}`} /></span>}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function CardBlock({ card, o, today }: { card: CardRow; o: CardOverview; today: string }) {
  const id = `cartao-${card.id}`
  const best = bestPurchaseDay({ closingDay: card.closing_day, dueDay: card.due_day }, today)
  const relevant = [
    ...o.invoices.filter((i) => i.state === 'paid').slice(-1),
    ...o.invoices.filter((i) => i.state === 'closed' || i.state === 'open'),
    ...o.invoices.filter((i) => i.state === 'future').slice(0, 3),
  ]
  const max = Math.max(1, ...o.upcoming.map((u) => u.cents))
  const hasUpcoming = o.upcoming.some((u) => u.cents > 0)
  // Até a última fatura que ainda tem parcela (os meses vazios do fim não aparecem)
  const lastWith = o.upcoming.reduce((last, u, i) => (u.cents > 0 ? i : last), -1)
  const shown = o.upcoming.slice(0, lastWith + 1)
  const usedPct = o.limit && o.limit.total > 0 ? ((o.limit.total - o.limit.available) / o.limit.total) * 100 : 0

  return (
    <section aria-labelledby={id} className="flex flex-col gap-5 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
      <div>
        <h3 id={id} className="text-lg font-semibold">{card.nickname}</h3>
        <p className="text-sm text-muted">fecha dia {card.closing_day} · vence dia {card.due_day}</p>
        <p className="mt-1 text-sm">Melhor dia para comprar: <strong>dia {best.day}</strong> <span className="text-muted">(paga só em cerca de {best.daysToPay} dias)</span></p>
      </div>

      {o.limit ? (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold">Limite</h4>
          <Progress pct={usedPct} tone={o.limit.available < 0 ? 'bad' : usedPct >= 80 ? 'warn' : 'brand'} label={`${card.nickname}: limite usado`} />
          <p className="text-sm">
            {o.limit.available < 0
              ? <span className="font-medium text-bad">Acima do limite em <Money cents={-o.limit.available} /></span>
              : <>Disponível <Money cents={o.limit.available} className="font-semibold" /></>}
            <span className="text-muted"> de <Money cents={o.limit.total} /> · usado <Money cents={o.committedCents} /> (faturas a pagar + parcelas futuras)</span>
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">Limite não informado. Ele vem sozinho ao importar a fatura do Itaú em PDF, ou informe em <Link to="/contas" className="text-brand underline">Contas e cartões</Link>.</p>
      )}

      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">Faturas</h4>
        {relevant.length === 0 ? <p className="text-sm text-muted">Sem lançamentos neste cartão.</p> : (
          <ul className="flex flex-col divide-y divide-line text-sm">
            {relevant.map((i) => {
              const dueMonth = monthOf(i.due)
              const value = i.state === 'closed' ? i.total - i.paid : monthOf(i.due) === o.openDueMonth ? o.openExpectedCents : i.total
              return (
                <li key={i.month}>
                  <Link to={`/lancamentos?origem=cartoes&cartao=${card.id}&fatura=${dueMonth}`}
                    className="flex min-h-11 items-center justify-between gap-3 py-2 hover:bg-card2">
                    <span className="min-w-0">
                      <span className="block font-medium"><span className="sr-only">Ver os lançamentos da fatura de {card.nickname}: </span>Vence {formatDateBR(i.due)}</span>
                      <span className={`flex flex-wrap items-center gap-2 ${i.state === 'closed' ? 'font-medium text-warn' : 'text-muted'}`}>
                        {INVOICE_LABEL[i.state]}{i.state === 'closed' && i.paid > 0 ? ' (parcial)' : ''}
                        {(i.state === 'paid' || i.state === 'closed') && i.vs.verdict !== null && <Delta vs={i.vs} goodWhen="down" compact />}
                      </span>
                      {dueMonth === o.openDueMonth && o.openProjectedCents > 0 && (
                        <span className="block text-xs text-muted">inclui <Money cents={o.openProjectedCents} /> de parcelas estimadas (ainda não importadas)</span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold"><Money cents={value} /><span aria-hidden="true" className="text-muted">›</span></span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">Próximas parcelas (por fatura que vence em)</h4>
        {!hasUpcoming ? <p className="text-sm text-muted">Nenhuma parcela nas próximas faturas.</p> : (
          <ul className="flex flex-col gap-2">
            {shown.map((u) => (
              <li key={u.dueMonth} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-3 text-sm">
                <span>{short(u.dueMonth)}</span>
                <Progress pct={(u.cents / max) * 100} label={`${card.nickname}: parcelas da fatura de ${monthLabel(u.dueMonth)}`} />
                <Money cents={u.cents} className="text-right" />
              </li>
            ))}
          </ul>
        )}
      </div>

      {o.endings.length > 0 && (
        <section aria-labelledby={`${id}-terminam`} className="flex flex-col gap-2 rounded-2xl bg-card2 p-3">
          <h4 id={`${id}-terminam`} className="text-sm font-semibold">Parcelas que terminam nas próximas 6 faturas</h4>
          <ul className="flex flex-col gap-1 text-sm">
            {o.endings.map((e) => (
              <li key={e.dueMonth}>
                <strong>{short(e.dueMonth)}:</strong> {e.count === 1 ? 'acaba 1 parcela' : `acabam ${String(e.count)} parcelas`} · libera{' '}
                <Money cents={e.freedCents} /> por mês a partir da fatura de {short(shiftMonth(e.dueMonth, 1))}
              </li>
            ))}
          </ul>
        </section>
      )}

      {o.plans.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold">Quando cada parcelamento termina</h4>
          <ul className="flex flex-col divide-y divide-line text-sm">
            {o.plans.map((p) => (
              <li key={p.key} className="flex flex-col gap-1 py-2">
                <span className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{p.description}</span>
                  <span className="whitespace-nowrap"><Money cents={p.amountCents} />/mês</span>
                </span>
                <Progress pct={(p.billed / p.total) * 100} tone="ok" label={`${p.description}: ${String(p.billed)} de ${String(p.total)} parcelas já faturadas`} />
                <span className="text-muted">
                  {p.billed} de {p.total} já faturadas · termina na fatura de {short(p.lastDueMonth)} · ainda faltam <Money cents={p.remainingCents} />
                  {p.projected ? ' · estimado pela última parcela importada' : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm">Ainda a pagar em parcelas neste cartão: <Money cents={o.installmentsLeftCents} className="font-semibold" /></p>
        </div>
      )}

      <Simulador card={card} o={o} today={today} />
    </section>
  )
}

function Simulador({ card, o, today }: { card: CardRow; o: CardOverview; today: string }) {
  const [value, setValue] = useState('')
  const [parcels, setParcels] = useState('1')
  const cents = parseBRLToCents(value)
  const n = Number(parcels)
  const sim = cents !== null && cents > 0 && n >= 1 ? simulatePurchase(o, { closingDay: card.closing_day, dueDay: card.due_day }, cents, n, today) : null
  return (
    <details className="rounded-2xl border border-line p-3">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Simular uma compra parcelada</summary>
      <div className="mt-2 flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Valor total em R$" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0,00" />
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Número de parcelas</span>
            <select value={parcels} onChange={(e) => setParcels(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3">
              {Array.from({ length: 24 }, (_, i) => i + 1).map((k) => <option key={k} value={k}>{k === 1 ? 'À vista' : `${String(k)}x`}</option>)}
            </select>
          </label>
        </div>
        {value.trim() !== '' && cents === null && <p role="alert" className="text-sm text-bad">Valor inválido. Exemplo: 1.200,00</p>}
        {sim && (
          <div aria-live="polite" className="flex flex-col gap-2 text-sm">
            <p>Comprando hoje, a 1ª parcela entra na fatura que vence em {monthLabel(sim.rows[0]?.dueMonth ?? o.openDueMonth).toLowerCase()}.</p>
            <ul className="flex flex-col divide-y divide-line">
              {sim.rows.map((r) => (
                <li key={r.dueMonth} className="flex justify-between gap-2 py-1">
                  <span>{short(r.dueMonth)}</span>
                  <span className="text-right"><Money cents={r.before} /> + <Money cents={r.add} /> = <Money cents={r.after} className="font-semibold" /></span>
                </li>
              ))}
            </ul>
            <p className="text-muted">Faturas: o que já está previsto + a nova parcela. Juros do parcelamento, se houver, não entram na conta.</p>
            {sim.limitAfter !== null && (
              <p className={sim.limitAfter < 0 ? 'font-medium text-bad' : ''}>
                {sim.limitAfter < 0 ? <>Passaria do limite em <Money cents={-sim.limitAfter} />.</> : <>Limite disponível depois da compra: <Money cents={sim.limitAfter} className="font-semibold" />.</>}
              </p>
            )}
            <Button type="button" variant="ghost" onClick={() => { setValue(''); setParcels('1') }}>Limpar</Button>
          </div>
        )}
      </div>
    </details>
  )
}
