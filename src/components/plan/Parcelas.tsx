import { useMemo } from 'react'
import { toTx, useCards, useTransactions } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { cardInvoices, futureInstallments, installmentEndings, type Invoice } from '../../domain/planning'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { monthLabel, monthOf, shiftMonth } from '../../lib/months'
import { Money } from '../Money'
import { Notice } from '../ui'
import { Progress } from './common'

const INVOICE_LABEL: Record<Invoice['state'], string> = { open: 'Aberta', closed: 'Fechada, a pagar', paid: 'Paga', future: 'Futura' }

export function Parcelas() {
  const { meId } = useViewer()
  const txs = useTransactions(meId)
  const cards = useCards(meId)
  const today = todayInSaoPaulo()
  const all = useMemo(() => (txs.data ?? []).map(toTx), [txs.data])
  const timeline = useMemo(() => futureInstallments(all, today), [all, today])
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(monthOf(today), i + 1))
  const max = Math.max(1, ...months.map((m) => timeline.byMonth.get(m) ?? 0))
  const endings = installmentEndings(timeline.plans, today)

  if (txs.isPending || cards.isPending) return <p>Carregando…</p>

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="faturas" className="flex flex-col gap-3">
        <h3 id="faturas" className="font-semibold">Faturas dos seus cartões</h3>
        {(cards.data ?? []).filter((c) => !c.archived).length === 0 && <Notice>Nenhum cartão cadastrado.</Notice>}
        {(cards.data ?? []).filter((c) => !c.archived).map((c) => {
          const inv = cardInvoices(all, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }, today)
          const relevant = [...inv.filter((i) => i.state === 'closed' || i.state === 'open'), ...inv.filter((i) => i.state === 'future').slice(0, 3)]
          const lastPaid = inv.filter((i) => i.state === 'paid').slice(-1)
          return (
            <div key={c.id} className="rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4">
              <p className="font-medium">{c.nickname} <span className="text-sm text-muted">· fecha dia {c.closing_day}, vence dia {c.due_day}</span></p>
              {relevant.length + lastPaid.length === 0 ? <p className="text-sm text-muted">Sem lançamentos neste cartão.</p> : (
                <table className="mt-2 w-full text-sm">
                  <thead className="text-left text-muted"><tr><th className="font-normal">Fatura</th><th className="font-normal">Vence</th><th className="font-normal">Situação</th><th className="text-right font-normal">Valor</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {[...lastPaid, ...relevant].map((i) => (
                      <tr key={i.month}>
                        <td className="py-2 pr-2">{monthLabel(i.month)}</td>
                        <td className="num whitespace-nowrap pr-2">{formatDateBR(i.due)}</td>
                        <td className={`pr-2 ${i.state === 'closed' ? 'font-medium text-warn' : ''}`}>
                          {INVOICE_LABEL[i.state]}{i.state === 'closed' && i.paid > 0 ? ' (parcial)' : ''}
                        </td>
                        <td className="whitespace-nowrap text-right"><Money cents={i.state === 'closed' ? i.total - i.paid : i.total} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )
        })}
      </section>

      {endings.length > 0 && (
        <section aria-labelledby="fim-parcelas" className="flex flex-col gap-2 rounded-3xl bg-card2 p-4">
          <h3 id="fim-parcelas" className="font-semibold">Parcelas que terminam nos próximos 6 meses</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {endings.map((e) => (
              <li key={e.month}>
                <strong>{monthLabel(e.month)}:</strong> {e.count === 1 ? 'acaba 1 parcela' : `acabam ${e.count} parcelas`} · libera{' '}
                <Money cents={e.freedCents} /> por mês a partir de {monthLabel(shiftMonth(e.month, 1)).toLowerCase()}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="linha-tempo" className="flex flex-col gap-3">
        <h3 id="linha-tempo" className="font-semibold">Parcelas: próximos 12 meses</h3>
        {timeline.plans.length === 0 ? <Notice>Nenhuma compra parcelada com parcelas futuras.</Notice> : (
          <>
            <ul className="flex flex-col gap-2">
              {months.map((m) => {
                const v = timeline.byMonth.get(m) ?? 0
                return (
                  <li key={m} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-sm">
                    <span>{monthLabel(m).replace(' de ', '/').slice(0, 3).toLowerCase()}/{m.slice(2, 4)}</span>
                    <Progress pct={(v / max) * 100} label={`${monthLabel(m)}: parcelas`} />
                    <Money cents={v} className="text-right" />
                  </li>
                )
              })}
            </ul>
            <h4 className="mt-2 text-sm font-medium">Quando cada parcelamento termina</h4>
            <ul className="flex flex-col divide-y divide-line rounded-3xl bg-card shadow-[var(--shadow-soft)] text-sm">
              {timeline.plans.map((p) => (
                <li key={p.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                  <span className="min-w-0">
                    <span className="block font-medium">{p.description}</span>
                    <span className="text-muted">faltam {p.remaining} de {p.total} · termina em {monthLabel(p.lastMonth).toLowerCase()}{p.projected ? ' · estimado pela última parcela importada' : ''}</span>
                  </span>
                  <span><Money cents={p.amountCents} />/mês</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}
