import { useMemo, useState } from 'react'
import { displayName } from '../../domain/cleanName'
import { Link } from 'react-router'
import { toTx, useBills, type AccountRow, type CardRow, type Category, type TxRow } from '../../data/finance'
import { useHomePrefs } from '../../data/homePrefs'
import { notBillCategories } from '../../domain/billSuggest'
import { labelOf } from '../../domain/categoryTree'
import { cancelKey, detectRecurring, notRecurringKey, recurringTotals, type RecurringBadge, type RecurringItem } from '../../domain/recurring'
import { formatCents } from '../../lib/money'
import { monthOf } from '../../lib/months'
import { CategoryIcon } from '../CategoryIcon'
import { Icon } from '../icons'
import { Sheet } from '../layout/Sheet'
import { TwoCol } from '../layout/TwoCol'
import { Money } from '../Money'
import { BillForm } from '../plan/ContasPagar'
import { useToast } from '../Toast'

type Mostrar = 'todas' | 'personal' | 'household'
const BADGE: Record<RecurringBadge, [string, string]> = {
  fixa: ['✓ Conta fixa', 'bg-ok-bg text-ok'],
  aumentou: ['↑ Aumentou', 'bg-bad-bg text-bad'],
  parecido: ['Parecido com outro', 'bg-warn-bg text-warn'],
  parou: ['Parou?', 'bg-warn-bg text-warn'],
  varia: ['Valor varia', 'bg-card2 text-muted'],
}
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })

/**
 * Aba Recorrentes: o que se repete todo mês, encontrado sozinho (`detectRecurring`). "Assinaturas e serviços" e
 * "Contas da casa"; ações: Virar conta fixa (cria a conta a pagar), Não é recorrente (só some da lista), Marcar como cancelada.
 */
export function Recorrentes({ txs, categories, cards, accounts, own, today }: {
  txs: TxRow[]; categories: Category[]; cards: CardRow[]; accounts: AccountRow[]; own: boolean; today: string
}) {
  const bills = useBills()
  const prefs = useHomePrefs()
  const toast = useToast()
  const [mostrar, setMostrar] = useState<Mostrar>('todas')
  const [virar, setVirar] = useState<RecurringItem | null>(null)
  const items = useMemo(() => detectRecurring({
    txs: txs.map(toTx), bills: (bills.data ?? []).map((b) => ({ id: b.id, description: b.description, archived: b.archived })),
    dismissed: prefs.dismissed, today, skipCategories: notBillCategories(categories), categoryLabel: (id) => labelOf(categories, id),
  }), [txs, bills.data, prefs.dismissed, today, categories])
  const shown = items.filter((r) => mostrar === 'todas' || r.scope === mostrar)
  const totals = recurringTotals(shown)
  const sourceOf = (r: RecurringItem) => (r.cardId ? cards.find((c) => c.id === r.cardId)?.nickname ?? 'Cartão' : accounts.find((a) => a.id === r.accountId)?.nickname ?? 'Conta')
  const name = (key: string) => items.find((r) => r.key === key)?.description ?? key

  const dismiss = (k: string, message: string) => {
    prefs.dismiss(k)
    toast({ message })
  }

  const attention = shown.flatMap((r) => {
    const out: { key: string; icon: 'up' | 'risk' | 'dots'; tone: string; text: string }[] = []
    if (r.badges.includes('aumentou')) out.push({ key: `a${r.key}`, icon: 'up', tone: 'bg-bad-bg', text: `${displayName(r.description)} aumentou ${r.increasePct}% (${formatCents(r.increaseCents)} a mais por mês)` })
    if (r.badges.includes('parou')) out.push({ key: `p${r.key}`, icon: 'dots', tone: 'bg-card2', text: `${displayName(r.description)} não aparece desde ${dm(r.lastDate)}` })
    return out
  })
  const similar = shown.filter((r) => r.badges.includes('parecido'))
  if (similar.length > 1) {
    attention.push({ key: 'similar', icon: 'risk', tone: 'bg-warn-bg', text: `${similar.length} serviços parecidos: ${formatCents(similar.reduce((s, r) => s + r.latest, 0))} por mês` })
  }

  const side = (
    <>
      <section aria-labelledby="rec-resumo" className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
        <h2 id="rec-resumo" className="flex items-center gap-2 text-base font-bold"><Icon name="calendar" size={18} className="text-muted" />Recorrentes</h2>
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-bad-bg px-3 py-2"><dt className="text-xs text-bad">Por mês</dt><dd className="font-bold text-bad"><Money cents={totals.monthly} /></dd></div>
          <div className="rounded-2xl bg-card2 px-3 py-2"><dt className="text-xs text-muted">Por ano</dt><dd className="font-bold"><Money cents={totals.yearly} /></dd></div>
          <div className="rounded-2xl bg-card2 px-3 py-2"><dt className="text-xs text-muted">Encontradas</dt><dd className="font-bold">{totals.found}</dd></div>
          <div className="rounded-2xl bg-ok-bg px-3 py-2"><dt className="text-xs text-ok">Já são contas fixas</dt><dd className="font-bold text-ok">{totals.fixed}</dd></div>
        </dl>
        <p className="text-xs text-muted">O app encontra sozinho o que aparece pelo menos 3 meses seguidos com valor parecido. Parcelas, mercado e investimentos ficam de fora.</p>
      </section>
      {attention.length > 0 && (
        <section aria-labelledby="rec-atencao" className="flex flex-col gap-2 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
          <h2 id="rec-atencao" className="flex items-center gap-2 text-base font-bold"><Icon name="risk" size={18} className="text-muted" />Pede atenção</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {attention.map((a) => <li key={a.key} className={`flex items-start gap-2 rounded-2xl px-3 py-2 ${a.tone}`}><Icon name={a.icon} size={16} className="mt-0.5 shrink-0" />{a.text}</li>)}
          </ul>
        </section>
      )}
      <section aria-labelledby="rec-mostrar" className="flex flex-col gap-2 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
        <h2 id="rec-mostrar" className="text-base font-bold">Mostrar</h2>
        <div role="radiogroup" aria-label="Mostrar recorrentes" className="grid grid-cols-3 rounded-full bg-card2 p-1">
          {([['todas', 'Todas'], ['personal', 'Pessoal'], ['household', 'Casa']] as const).map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={mostrar === k} onClick={() => setMostrar(k)}
              className={`min-h-11 rounded-full px-2 text-sm font-semibold ${mostrar === k ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted'}`}>{label}</button>
          ))}
        </div>
      </section>
    </>
  )

  const group = (g: 'servicos' | 'casa', title: string) => {
    const list = shown.filter((r) => r.group === g)
    if (list.length === 0) return null
    const perMonth = list.filter((r) => !r.badges.includes('parou')).reduce((s, r) => s + r.latest, 0)
    return (
      <section aria-labelledby={`rec-${g}`} className="overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line bg-card2/40 px-4 py-2.5">
          <h2 id={`rec-${g}`} className="text-sm font-bold">{title} · {list.length}</h2>
          <span className="text-sm text-muted"><Money cents={perMonth} /> por mês</span>
        </div>
        <ul className="divide-y divide-line">
          {list.map((r) => {
            const approx = r.badges.includes('varia')
            return (
              <li key={r.key} className="flex flex-col gap-2 px-4 py-3 xl:grid xl:grid-cols-[minmax(0,1fr)_7rem_auto] xl:items-center xl:gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <CategoryIcon categoryId={r.categoryId} size={36} />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{displayName(r.description)}</span>
                      {r.badges.map((b) => <span key={b} className={`rounded-full px-2 py-0.5 text-xs font-bold ${BADGE[b][1]}`}>{b === 'aumentou' ? `↑ Aumentou ${r.increasePct}%` : BADGE[b][0]}</span>)}
                      {r.scope === 'household' && <span className="rounded-full bg-card2 px-2 py-0.5 text-xs font-semibold">Casa</span>}
                    </p>
                    <p className="text-sm text-muted">Todo mês, {approx ? '~' : ''}dia {r.day} · {sourceOf(r)}
                      {r.badges.includes('parecido') && r.similar.length > 0 && ` · parecido com ${r.similar.map(name).join(', ')}`}</p>
                    <p className="num text-sm text-muted">
                      <span className="sr-only">Últimos meses: </span>{r.last.map(reais).join(' · ')}
                      {' · '}{r.next ? `próxima ${approx ? '≈ ' : ''}${dm(r.next)}` : r.badges.includes('parou') ? `última em ${dm(r.lastDate)}` : ''}
                    </p>
                  </div>
                </div>
                <p className="font-bold xl:text-right">{approx && '≈ '}<Money cents={r.latest} /></p>
                <div className="flex flex-wrap gap-2 xl:flex-nowrap xl:justify-end">
                  {r.billId ? (
                    <Link to="/planejar?aba=contas" aria-label={`Ver a conta fixa ${displayName(r.description)}`} className="inline-flex min-h-11 items-center rounded-full bg-card2 px-4 text-sm font-semibold text-brand">Ver ›</Link>
                  ) : !own ? null : r.badges.includes('parou') ? (
                    <button type="button" onClick={() => dismiss(cancelKey(r.key, monthOf(today)), `${displayName(r.description)} marcada como cancelada.`)}
                      aria-label={`Marcar como cancelada: ${displayName(r.description)}`} className="min-h-11 rounded-full bg-brand px-4 text-sm font-semibold text-brand-ink">Marcar como cancelada</button>
                  ) : (
                    <>
                      <button type="button" onClick={() => setVirar(r)} aria-label={`Virar conta fixa: ${displayName(r.description)}`} className="min-h-11 whitespace-nowrap rounded-full bg-brand px-4 text-sm font-semibold text-brand-ink">Virar conta fixa</button>
                      <button type="button" onClick={() => dismiss(notRecurringKey(r.key), `${displayName(r.description)} saiu da lista.`)}
                        aria-label={`Não é recorrente: ${displayName(r.description)}`} className="min-h-11 whitespace-nowrap rounded-full bg-card2 px-4 text-sm font-semibold text-brand">Não é recorrente</button>
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    )
  }

  const main = (
    <div className="flex min-w-0 flex-col gap-4">
      {shown.length === 0 ? (
        <p className="rounded-3xl bg-card p-4 text-muted shadow-[var(--shadow-soft)]">
          Nenhuma compra que se repete encontrada. Ela aparece aqui depois de 3 meses seguidos com valor parecido.
        </p>
      ) : (
        <>
          {group('servicos', 'Assinaturas e serviços')}
          {group('casa', 'Contas da casa')}
        </>
      )}
      <Sheet open={virar !== null} onClose={() => setVirar(null)} title="Virar conta fixa" side="center">
        {virar && (
          <BillForm scope={virar.scope} initial={null}
            prefill={{ key: notRecurringKey(virar.key), description: virar.description, day: virar.day, amountCents: virar.latest, estimated: virar.badges.includes('varia'), categoryId: virar.categoryId, cardId: virar.scope === 'personal' ? virar.cardId : null }}
            onDone={() => setVirar(null)} />
        )}
      </Sheet>
    </div>
  )
  return <TwoCol main={main} side={side} sideLabel="Resumo dos recorrentes" sideAfter />
}
