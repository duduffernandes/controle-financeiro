import { useMemo, useState } from 'react'
import { Fit } from '../Fit'
import { Link } from 'react-router'
import type { BudgetRow, Category } from '../../data/finance'
import { categoryStats } from '../../domain/analysis'
import { compareMonth, costByCategory, cutoffDate, type Driver, type Entry } from '../../domain/average'
import { budgetKeys, groupIdOf, rollupDrivers } from '../../domain/categoryTree'
import { targetBar } from '../../domain/targetBar'
import { formatCents as brl, type Cents } from '../../lib/money'
import { monthOf, type YearMonth } from '../../lib/months'
import { CategoryDot } from '../CategoryIcon'
import { BarraAlvo } from '../home/Caixa'
import { TwoCol } from '../layout/TwoCol'
import { Money } from '../Money'
import { OndeFoi, Pct, groupInfo } from '../analise/parts'

type Ordem = 'valor' | 'acima'

/**
 * Aba Categorias: um cartão por grupo com o gasto do mês, a barra contra a média (verde/laranja/vermelho),
 * orçamento pessoal e subcategorias; ao lado, "Pra onde foi" e a ordem. Conta só os lançamentos da lista
 * (da pessoa), respeitando origem e Pessoal/Casa.
 */
export function CategoriasDoMes({ entries, dataMonths, month, today, window, me, categories, budgets, personalByCat, countByCat, linkOf, invoice = null }: {
  entries: Entry[]; dataMonths: Set<YearMonth>; month: YearMonth; today: string; window: number; me: string
  /** Cartões: as compras contam pela fatura (datas já trocadas pelo mês do vencimento); `open` = fatura ainda pode crescer */
  invoice?: { label: string; open: boolean } | null
  categories: Category[]; budgets: BudgetRow[]; personalByCat: Map<string | null, Cents>; countByCat: Map<string | null, number>
  linkOf: (groupId: string | null) => string
}) {
  const [ordem, setOrdem] = useState<Ordem>('valor')
  const byInvoice = invoice !== null
  const d = useMemo(() => {
    const cats = categories
    const isCurrent = !byInvoice && month === monthOf(today)
    const cut = isCurrent ? today : cutoffDate(month, 31)
    const c = compareMonth({ entries, me, month, today, window, dataMonths })
    const spent: Driver[] = [...costByCategory(entries.filter((e) => monthOf(e.date) === month && e.date <= cut))]
      .map(([categoryId, current]) => ({ categoryId, current, average: 0, diff: current }))
    const drivers = c.status === 'ok' ? c.all : spent
    const groups = rollupDrivers(drivers, cats, null)
    const rows = entries.filter((e) => !e.outsideAverage && e.date <= today).map((e) => ({ date: e.date, cents: e.cents, categoryId: groupIdOf(cats, e.categoryId) }))
    const stats = categoryStats(groups, rows, month, dataMonths).filter((s) => s.current > 0)
    return { c, drivers, spentGroups: rollupDrivers(spent, cats, null), stats, isCurrent }
  }, [entries, dataMonths, month, today, window, me, categories, byInvoice])

  const sum = (from: Map<string | null, Cents | number>, id: string | null) => {
    if (id === null) return from.get(null) ?? 0
    let s = 0
    for (const [cat, v] of from) if (cat !== null && budgetKeys(categories, cat).includes(id)) s += v
    return s
  }
  const sorted = [...d.stats].sort((a, b) => (ordem === 'valor' ? b.current - a.current : (b.pct ?? -1e9) - (a.pct ?? -1e9)))
  const total = d.spentGroups.reduce((t, g) => t + Math.max(0, g.current), 0)

  const side = (
    <>
      <OndeFoi id="lanc-onde" groups={d.spentGroups} cats={categories} linkOf={(id) => linkOf(id ?? null)}>
        {d.c.status === 'ok' && (
          <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <div className="relative min-w-0 overflow-hidden rounded-2xl bg-card2 px-3 py-2"><dt className="text-xs text-muted">Total gasto</dt><dd className="font-bold"><Fit><Money cents={total} /></Fit></dd></div>
            <div className="relative min-w-0 overflow-hidden rounded-2xl bg-card2 px-3 py-2"><dt className="text-xs text-muted">Vs. média</dt><dd className="truncate"><Pct pct={d.c.pct === null ? null : Math.round(d.c.pct)} /></dd></div>
          </dl>
        )}
      </OndeFoi>
      <section aria-labelledby="lanc-ordem" className="flex flex-col gap-2 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
        <h2 id="lanc-ordem" className="text-base font-bold">Ordenar</h2>
        <div role="radiogroup" aria-label="Ordenar categorias" className="grid grid-cols-2 rounded-full bg-card2 p-1">
          {([['valor', 'Maior valor'], ['acima', 'Mais acima da média']] as const).map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={ordem === k} onClick={() => setOrdem(k)}
              className={`min-h-11 rounded-full px-2 text-sm font-semibold ${ordem === k ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted'}`}>{label}</button>
          ))}
        </div>
      </section>
    </>
  )

  const note = invoice && (
    <p className="text-sm text-muted">
      Contando pela fatura que vence em {invoice.label}: a soma bate com o total da fatura, e a média é a das faturas anteriores.
      {invoice.open && ' Esta fatura ainda está aberta: o valor pode subir até o fechamento.'}
    </p>
  )
  const main = sorted.length === 0 ? <>{note}<p className="rounded-3xl bg-card p-4 text-muted shadow-[var(--shadow-soft)]">{invoice ? 'Nenhum gasto nesta fatura.' : 'Nenhum gasto neste período.'}</p></> : (<>{note}
    <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
      {sorted.map((s) => {
        const g = groupInfo(categories, s.id)
        const bar = targetBar(s.current, s.average, s.max)
        const budget = s.id ? budgets.find((b) => b.category_id === s.id)?.limit_cents ?? null : null
        const subs = s.id === null ? [] : rollupDrivers(d.drivers, categories, s.id).filter((x) => x.current > 0)
        const n = sum(countByCat, s.id)
        const pill = s.average === null ? null : bar.tone === 'bad' ? ['Novo máximo', 'bg-bad-bg text-bad'] : s.pct !== null && Math.abs(s.pct) <= 5 ? ['Na média', 'bg-card2 text-muted']
          : s.current > s.average ? ['Acima da média', 'bg-warn-bg text-warn'] : ['Abaixo da média', 'bg-ok-bg text-ok']
        const text = s.average === null ? 'Sem meses anteriores para comparar.'
          : bar.tone === 'bad' ? `Passou o máximo anterior${s.max ? ` (${brl(s.max)})` : ''}.`
            : bar.tone === 'warn' ? `Passou a média (${brl(s.average)}) · o alvo agora é o máximo.` : 'Abaixo da média.'
        return (
          <li key={s.id ?? 'none'} className="flex min-w-0 flex-col gap-2.5 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <h3 className="flex min-w-0 items-center gap-2 font-semibold"><CategoryDot icon={g.icon} color={g.color} size={32} /><span className="truncate">{g.name}</span></h3>
              {pill && <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${pill[1]}`}>{pill[0]}</span>}
            </div>
            <p className="text-2xl font-extrabold"><Money cents={s.current} /></p>
            <BarraAlvo bar={bar} label={`Gasto em ${g.name}`} />
            <p className="text-sm text-muted">{text}{d.isCurrent && s.average !== null ? ' Comparado até hoje.' : ''}</p>
            {budget !== null && (
              <p className="text-sm text-muted">Orçamento pessoal: <Money cents={sum(personalByCat, s.id)} className="font-semibold text-ink" /> de <Money cents={budget} /></p>
            )}
            {subs.length > 1 && (
              <ul aria-label={`Subcategorias de ${g.name}`} className="divide-y divide-line border-t border-line text-sm">
                {subs.map((x) => (
                  <li key={x.categoryId ?? 'g'} className="flex min-h-10 items-center justify-between gap-2">
                    <span className="truncate">{x.categoryId === s.id ? `${g.name} (geral)` : categories.find((c) => c.id === x.categoryId)?.name ?? 'Outra'}</span>
                    <Money cents={x.current} className="font-semibold" />
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-auto text-sm text-muted">
              {n} {n === 1 ? 'lançamento' : 'lançamentos'} ·{' '}
              <Link to={linkOf(s.id)} className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-2 hover:underline">
                Ver lançamentos<span className="sr-only"> de {g.name}</span> ›
              </Link>
            </p>
          </li>
        )
      })}
    </ul></>
  )
  return <TwoCol main={main} side={side} sideLabel="Resumo das categorias" />
}

