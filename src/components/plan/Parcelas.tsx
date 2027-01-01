import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toTx, useCards, useTransactions, type CardRow } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { bestPurchaseDay, cardOverview, simulatePurchase, type CardOverview } from '../../domain/cardView'
import { futureInstallments, installmentEndings, invoiceDue, invoiceMonthOf, type Invoice } from '../../domain/planning'
import { cutoffDate } from '../../domain/average'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { monthLabel, monthOf, shiftMonth, type YearMonth } from '../../lib/months'
import { Icon } from '../icons'
import { TwoCol } from '../layout/TwoCol'
import { PaceBar, Panel, Tile, panel } from './parts'
import { Delta } from '../charts'
import { Money } from '../Money'
import { Button, Esqueleto, Field, Notice, Vazio } from '../ui'
import { selectClass } from './common'

const INVOICE_LABEL: Record<Invoice['state'], string> = { open: 'Aberta', closed: 'Fechada, a pagar', paid: 'Paga', future: 'Futura' }
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
/** "fev/27" */
const short = (m: YearMonth) => `${MES[Number(m.slice(5, 7)) - 1] ?? ''}/${m.slice(2, 4)}`

export function Parcelas({ onSummary }: { onSummary: (s: string) => void }) {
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
  const openSum = overviews.reduce((t, x) => t + x.o.openExpectedCents, 0)
  const futureSum = overviews.reduce((t, x) => t + x.o.installmentsLeftCents, 0)
  const loading = txs.isPending || cards.isPending

  useEffect(() => {
    if (loading) return
    onSummary(active.length === 0 ? 'Nenhum cartão cadastrado' : `${formatCents(openSum)} em faturas abertas · ${formatCents(futureSum)} em parcelas futuras`)
  }, [loading, active.length, openSum, futureSum, onSummary])

  if (loading) return <Esqueleto linhas={4} texto="Carregando cartões…" />
  if (active.length === 0) {
    return <Notice>Nenhum cartão cadastrado. <Link to="/contas" className="underline">Cadastrar um cartão</Link></Notice>
  }

  // Próximas 6 faturas (depois da aberta), por cartão
  const months = selected[0]?.o.upcoming.slice(0, 6).map((u) => u.dueMonth) ?? []
  const cents = (o: CardOverview, m: YearMonth) => o.upcoming.find((u) => u.dueMonth === m)?.cents ?? 0
  const endings = selected.flatMap(({ card, o }) => o.endings.map((e) => ({ ...e, card: card.nickname })))
    .sort((x, y) => x.dueMonth.localeCompare(y.dueMonth))

  const main = (
    <>
      {active.length > 1 && (
        <div role="radiogroup" aria-label="Cartão" className="flex flex-wrap gap-2">
          {[{ id: null as string | null, nickname: 'Todos' }, ...active].map((c) => (
            <button key={c.id ?? 'todos'} type="button" role="radio" aria-checked={chosen === c.id}
              onClick={() => { const n = new URLSearchParams(params); if (c.id) n.set('cartao', c.id); else n.delete('cartao'); setParams(n, { replace: true }) }}
              className={`min-h-11 rounded-full border px-4 text-sm font-medium ${chosen === c.id ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card'}`}>{c.nickname}</button>
          ))}
        </div>
      )}

      <div className={`grid min-w-0 gap-4 ${selected.length > 1 ? 'xl:grid-cols-2' : ''}`}>
        {selected.map(({ card, o }) => <CardBlock key={card.id} card={card} o={o} today={today} />)}
      </div>

      {months.length > 0 && selected.some(({ o }) => o.upcoming.some((u) => u.cents > 0)) && (
        <section aria-labelledby="proximas-parcelas" className={panel}>
          <h2 id="proximas-parcelas" className="font-bold">Próximas parcelas por fatura</h2>
          {/* Estreito (celular): uma linha por fatura, sem cortar de lado (02/01/27). Largo: tabela por cartão. */}
          <div className="@container min-w-0">
          <ul className="flex flex-col divide-y divide-line text-sm @xl:hidden">
            {months.map((m) => {
              const total = selected.reduce((t, x) => t + cents(x.o, m), 0)
              return (
                <li key={m} className="flex flex-col gap-0.5 py-2">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold capitalize">{short(m)}</span>
                    {total ? <Money cents={total} className="whitespace-nowrap font-bold" /> : <span className="text-muted">—</span>}
                  </span>
                  {selected.length > 1 && selected.filter((x) => cents(x.o, m)).map((x) => (
                    <span key={x.card.id} className="flex justify-between gap-3 text-xs text-muted">
                      <span className="min-w-0 truncate">{x.card.nickname}</span><Money cents={cents(x.o, m)} className="whitespace-nowrap" />
                    </span>
                  ))}
                </li>
              )
            })}
          </ul>
          <div className="hidden min-w-0 overflow-x-auto @xl:block">
            <table className="w-full text-sm">
              <caption className="sr-only">Parcelas já combinadas nas próximas 6 faturas, por cartão</caption>
              <thead>
                <tr className="border-b border-line text-xs text-muted">
                  <th scope="col" className="py-2 text-left font-semibold">Cartão</th>
                  {months.map((m) => <th key={m} scope="col" className="py-2 text-right font-semibold">{short(m)}</th>)}
                </tr>
              </thead>
              <tbody>
                {selected.map(({ card, o }) => (
                  <tr key={card.id} className="border-b border-line">
                    <th scope="row" className="py-2 text-left font-semibold">{card.nickname}</th>
                    {months.map((m) => <td key={m} className="num whitespace-nowrap py-2 pl-2 text-right">{cents(o, m) ? <Money cents={cents(o, m)} /> : <span className="text-muted">—</span>}</td>)}
                  </tr>
                ))}
                {selected.length > 1 && (
                  <tr>
                    <th scope="row" className="py-2 text-left font-bold">Total por mês</th>
                    {months.map((m) => <td key={m} className="num whitespace-nowrap py-2 pl-2 text-right font-bold"><Money cents={selected.reduce((t, x) => t + cents(x.o, m), 0)} /></td>)}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          </div>
        </section>
      )}

      {endings.length > 0 && (
        <section aria-labelledby="terminam-logo" className={panel}>
          <h2 id="terminam-logo" className="font-bold">Terminam logo</h2>
          <p className="text-sm text-muted">Parcelamentos que acabam nas próximas 6 faturas.</p>
          <ul className="flex flex-col divide-y divide-line text-sm">
            {endings.map((e) => (
              <li key={`${e.card}-${e.dueMonth}`} className="py-2">
                <strong className="capitalize">{short(e.dueMonth)}</strong> · {e.card}: {e.count === 1 ? 'acaba 1 parcela' : `acabam ${String(e.count)} parcelas`} · libera{' '}
                <Money cents={e.freedCents} className="font-semibold text-ok" /> por mês a partir da fatura de {short(shiftMonth(e.dueMonth, 1))}
              </li>
            ))}
          </ul>
        </section>
      )}

      {chosen === null && others.plans.length > 0 && (
        <section aria-labelledby="outras-parcelas" className={panel}>
          <h2 id="outras-parcelas" className="font-bold">Outras parcelas (fora do cartão)</h2>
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
    </>
  )

  const limits = overviews.filter((x) => x.o.limit)
  const side = (
    <>
      <Panel id="todos-cartoes" title="Todos os cartões" icon="card">
        <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
          <Tile label="Faturas abertas"><Money cents={openSum} /></Tile>
          <Tile label="Parcelas futuras"><Money cents={futureSum} /></Tile>
          {limits.length > 0 && <Tile label="Limite total"><Money cents={limits.reduce((t, x) => t + (x.o.limit?.total ?? 0), 0)} /></Tile>}
          {limits.length > 0 && <Tile label="Disponível" tone="ok"><Money cents={limits.reduce((t, x) => t + (x.o.limit?.available ?? 0), 0)} /></Tile>}
        </dl>
      </Panel>
      <Simulador overviews={overviews} today={today} />
    </>
  )

  return <TwoCol main={main} side={side} sideLabel="Resumo dos cartões e simulador" />
}

function CardBlock({ card, o, today }: { card: CardRow; o: CardOverview; today: string }) {
  const id = `cartao-${card.id}`
  const best = bestPurchaseDay({ closingDay: card.closing_day, dueDay: card.due_day }, today)
  // Mesmo formato do Início e de Contas: a próxima data de fechamento e de vencimento (dd/mm)
  const cycle = invoiceMonthOf(today, card.closing_day)
  const relevant = [
    ...o.invoices.filter((i) => i.state === 'paid').slice(-1),
    ...o.invoices.filter((i) => i.state === 'closed' || i.state === 'open'),
    ...o.invoices.filter((i) => i.state === 'future').slice(0, 3),
  ]
  const usedPct = o.limit && o.limit.total > 0 ? ((o.limit.total - o.limit.available) / o.limit.total) * 100 : 0
  const closed = o.invoices.filter((i) => i.state === 'closed').reduce((s, i) => s + i.total - i.paid, 0)

  return (
    <section aria-labelledby={id} className={panel}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={id} className="flex items-center gap-2 text-lg font-bold"><Icon name="card" size={18} className="text-muted" />{card.nickname}</h3>
        {card.last4 && <span className="text-xs text-muted"><span aria-hidden="true">•••</span><span className="sr-only">final </span>{card.last4}</span>}
      </div>
      <div>
        <p className="text-xs font-semibold text-muted">Fatura aberta</p>
        <Money cents={o.openExpectedCents} size="lg" />
        {o.openProjectedCents > 0 && <p className="text-xs text-muted">Inclui <Money cents={o.openProjectedCents} /> de parcelas estimadas (ainda não importadas)</p>}
      </div>
      {closed > 0 && <p className="text-sm font-medium text-warn">Fechada a pagar: <Money cents={closed} /></p>}
      {o.limit ? (
        <div className="flex flex-col gap-1">
          <PaceBar pct={usedPct} tone={o.limit.available < 0 ? 'bad' : usedPct >= 80 ? 'warn' : 'brand'} label={`${card.nickname}: ${Math.round(usedPct)}% do limite usado`} />
          <p className="text-sm">
            {o.limit.available < 0
              ? <span className="font-medium text-bad">Acima do limite em <Money cents={-o.limit.available} /></span>
              : <>{Math.round(usedPct)}% do limite de <Money cents={o.limit.total} /> · disponível <Money cents={o.limit.available} className="font-semibold" /></>}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">Limite não informado. Ele vem sozinho ao importar a fatura em PDF, ou informe em <Link to="/contas" className="text-brand underline">Contas e cartões</Link>.</p>
      )}
      <dl className="grid grid-cols-3 gap-2">
        <Tile label="Fecha">{formatDateBR(cutoffDate(cycle, card.closing_day)).slice(0, 5)}</Tile>
        <Tile label="Vence">{formatDateBR(invoiceDue(cycle, card.closing_day, card.due_day)).slice(0, 5)}</Tile>
        <Tile label="Melhor dia" tone="ok">Dia {best.day}</Tile>
      </dl>
      <p className="text-sm">Parcelas futuras: <Money cents={o.installmentsLeftCents} className="font-semibold" />
        <span className="text-muted"> · comprando no dia {best.day}, paga só em cerca de {best.daysToPay} dias</span></p>

      <details className="rounded-2xl border border-line px-3">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">Faturas e parcelamentos<span className="sr-only"> de {card.nickname}</span></summary>
        <div className="flex flex-col gap-4 pb-3">
          {relevant.length === 0 ? <Vazio icon="card">Sem lançamentos neste cartão.</Vazio> : (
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
                      </span>
                      <span className="flex shrink-0 items-center gap-1 whitespace-nowrap font-semibold"><Money cents={value} /><span aria-hidden="true" className="text-muted">›</span></span>
                    </Link>
                  </li>
                )
              })}
            </ul>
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
                    <PaceBar pct={(p.billed / p.total) * 100} tone="ok" label={`${p.description}: ${String(p.billed)} de ${String(p.total)} parcelas já faturadas`} />
                    <span className="text-muted">
                      {p.billed} de {p.total} já faturadas · termina na fatura de {short(p.lastDueMonth)} · ainda faltam <Money cents={p.remainingCents} />
                      {p.projected ? ' · estimado pela última parcela importada' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </details>
    </section>
  )
}

/** "Posso parcelar?": como ficam as próximas faturas e o limite com uma compra nova. */
function Simulador({ overviews, today }: { overviews: { card: CardRow; o: CardOverview }[]; today: string }) {
  const [value, setValue] = useState('')
  const [parcels, setParcels] = useState('1')
  const [cardId, setCardId] = useState(overviews[0]?.card.id ?? '')
  const chosen = overviews.find((x) => x.card.id === cardId) ?? overviews[0]
  const cents = parseBRLToCents(value)
  const n = Number(parcels)
  if (!chosen) return null
  const { card, o } = chosen
  const sim = cents !== null && cents > 0 && n >= 1 ? simulatePurchase(o, { closingDay: card.closing_day, dueDay: card.due_day }, cents, n, today) : null
  const best = bestPurchaseDay({ closingDay: card.closing_day, dueDay: card.due_day }, today)
  return (
    <Panel id="posso-parcelar" title="Posso parcelar?" icon="percent">
      <Field label="Valor total em R$" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0,00" />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">Número de parcelas</span>
          <select value={parcels} onChange={(e) => setParcels(e.target.value)} className={selectClass}>
            {Array.from({ length: 24 }, (_, i) => i + 1).map((k) => <option key={k} value={k}>{k === 1 ? 'À vista' : `${String(k)}x`}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">Cartão</span>
          <select value={card.id} onChange={(e) => setCardId(e.target.value)} className={selectClass}>
            {overviews.map((x) => <option key={x.card.id} value={x.card.id}>{x.card.nickname}</option>)}
          </select>
        </label>
      </div>
      {value.trim() !== '' && cents === null && <p role="alert" className="text-sm text-bad">Valor inválido. Exemplo: 1.200,00</p>}
      {sim && (
        <div aria-live="polite" className="flex flex-col gap-2 text-sm">
          <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <Tile label="Parcela/mês"><Money cents={sim.rows[0]?.add ?? 0} /></Tile>
            {sim.limitAfter !== null && <Tile label="Limite depois" tone={sim.limitAfter < 0 ? 'bad' : 'ok'}><Money cents={sim.limitAfter} /></Tile>}
          </dl>
          <p>Comprando hoje, a 1ª parcela entra na fatura que vence em {monthLabel(sim.rows[0]?.dueMonth ?? o.openDueMonth).toLowerCase()}.
            {' '}Comprando a partir do dia {best.day}, ela só vem na fatura seguinte.</p>
          <ul className="flex flex-col divide-y divide-line">
            {sim.rows.map((r) => (
              <li key={r.dueMonth} className="flex justify-between gap-2 py-1">
                <span>{short(r.dueMonth)}</span>
                <span className="text-right"><Money cents={r.before} /> + <Money cents={r.add} /> = <Money cents={r.after} className="font-semibold" /></span>
              </li>
            ))}
          </ul>
          <p className="text-muted">Faturas: o que já está previsto + a nova parcela. Juros do parcelamento, se houver, não entram na conta.</p>
          {sim.limitAfter !== null && sim.limitAfter < 0 && <p className="font-medium text-bad">Passaria do limite em <Money cents={-sim.limitAfter} />.</p>}
          <Button type="button" variant="ghost" className="w-fit" onClick={() => { setValue(''); setParcels('1') }}>Limpar</Button>
        </div>
      )}
    </Panel>
  )
}
