import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useCategories, useTransactions } from '../../data/finance'
import { compareMonth, costByCategory, cutoffDate, type AverageWindow, type Driver } from '../../domain/average'
import { labelOf } from '../../domain/categoryTree'
import { monthSeries } from '../../domain/dashboard'
import type { HomeSectionKey } from '../../domain/homeSections'
import { monthLabel, monthOf, type YearMonth } from '../../lib/months'
import { usePrefs } from '../../lib/PrefsContext'
import { ColumnChart } from '../charts'
import { Money } from '../Money'
import { MonthPicker } from '../MonthPicker'
import { Card, Notice, Pill } from '../ui'
import { CategoriasDrill } from './CategoriasDrill'
import { costUpTo, shortMonth, useCostEntries } from './Painel'
import { Rosca } from './Rosca'

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const short = (ym: YearMonth) => `${SHORT[Number(ym.slice(5, 7)) - 1] ?? ''}/${ym.slice(2, 4)}`

/**
 * Análise do mês (Meu/Casa, 3/6/12 meses, mês escolhido) com as quatro seções que a pessoa pode esconder:
 * Mês contra a média, Meu custo por mês, Pra onde foi o dinheiro e Categorias contra a média.
 */
export function Analise({ meId, today, householdLoading, isVisible }: {
  meId: string; today: string; householdLoading: boolean; isVisible: (k: HomeSectionKey) => boolean
}) {
  const { prefs, setPrefs } = usePrefs()
  const txs = useTransactions(meId)
  const categories = useCategories()
  const [month, setMonth] = useState<YearMonth>(monthOf(today))
  const view = prefs.averageView
  const window = prefs.averageWindow
  const cats = categories.data ?? []
  const catName = (id: string | null) => labelOf(cats, id)

  const { entries, dataMonths } = useCostEntries(meId, view)
  const series = useMemo(() => monthSeries(costUpTo(entries, meId), today, dataMonths, window, 6), [entries, meId, today, dataMonths, window])
  const c = useMemo(() => compareMonth({ entries, me: meId, month, today, window, dataMonths }), [entries, meId, month, today, window, dataMonths])
  // Gasto do mês por categoria, com os "fora da média" (para a rosca e quando ainda não há média)
  const spent = useMemo((): Driver[] => {
    const cut = month === monthOf(today) ? today : cutoffDate(month, 31)
    const inMonth = entries.filter((e) => monthOf(e.date) === month && e.date <= cut)
    return [...costByCategory(inMonth)].map(([categoryId, current]) => ({ categoryId, current, average: 0, diff: current }))
  }, [entries, month, today])

  // 12 meses por categoria: mesma conta da média (gasto da Casa entra pela metade)
  const history = useMemo(() => ({
    rows: entries.filter((e) => !e.outsideAverage && e.date <= today).map((e) => ({ date: e.date, categoryId: e.categoryId, cents: e.paidBy === null ? e.cents : Math.round(e.cents / 2) })),
    end: monthOf(today), dataMonths,
  }), [entries, today, dataMonths])

  const label = view === 'me' ? 'Meu custo real' : 'Custo total da casa'
  const listLink = (cat: string | null) => view === 'me'
    ? (cat ? `/lancamentos?mes=${month}&categoria=${cat}` : `/lancamentos?mes=${month}`)
    : `/casa?mes=${month}&categoria=${cat ?? 'none'}#lista-casa`
  const period = `${monthLabel(month)}${month === monthOf(today) ? ' até hoje' : ''}`

  const showMedia = isVisible('media')
  if (!showMedia && !isVisible('custoMes') && !isVisible('categorias') && !isVisible('rosca')) return null

  const radio = <T extends string | number>(group: string, options: [T, string][], value: T, onChange: (v: T) => void) => (
    <div role="radiogroup" aria-label={group} className="inline-flex rounded-full bg-card2 p-1">
      {options.map(([v, text]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`min-h-11 rounded-full px-4 text-sm font-semibold transition ${value === v ? 'bg-brand text-brand-ink shadow-sm' : ''}`}>{text}</button>
      ))}
    </div>
  )

  const drivers = (title: string, list: Driver[], up: boolean) => list.length > 0 && (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <ul className="flex flex-col gap-1 text-sm">
        {list.map((d) => (
          <li key={d.categoryId ?? 'none'}>
            <Link to={listLink(d.categoryId)} className="flex min-h-11 flex-col justify-center rounded-xl px-2 py-1 hover:bg-card2">
              <span className="flex items-center justify-between gap-2">
                <span className="font-medium">{catName(d.categoryId)}</span>
                <Pill kind={up ? 'up_bad' : 'down_good'}><Money cents={Math.abs(d.diff)} /></Pill>
              </span>
              <span className="text-muted"><Money cents={d.current} /> neste mês · média <Money cents={d.average} /></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )

  const loading = householdLoading || txs.isPending || categories.isPending

  return (
    <section aria-labelledby="analise" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="analise" className="text-xl font-bold">Análise do mês</h2>
        <MonthPicker value={month} onChange={(m) => setMonth(m > monthOf(today) ? monthOf(today) : m)} />
      </div>
      <div className="flex flex-wrap gap-2">
        {radio('Visão', [['me', 'Meu'], ['house', 'Casa']], view, (v) => setPrefs({ averageView: v }))}
        {radio('Meses na média', [[3, '3 meses'], [6, '6 meses'], [12, '12 meses']] as [AverageWindow, string][], window, (v) => setPrefs({ averageWindow: v }))}
      </div>

      {loading ? <p>Carregando…</p> : c.status === 'future' ? null : (
        <>
          {showMedia && (
            <Card aria-labelledby="media" className="rise flex flex-col gap-3">
              <h2 id="media" className="text-lg font-bold">Mês contra a média</h2>
              <p className="text-sm text-muted">
                {view === 'me'
                  ? 'Meu custo real = seus gastos pessoais + sua metade dos gastos da casa (não importa quem pagou).'
                  : 'Custo total da casa = tudo que foi marcado como Casa, pelos dois.'}
              </p>
              {c.status === 'no-history' ? (
                <div>
                  <p className="text-sm text-muted">{label} em {monthLabel(month)}{month === monthOf(today) ? ' (até hoje)' : ''}</p>
                  <p><Money cents={c.current} size="lg" /></p>
                  <Notice>Ainda não há nenhum mês completo antes deste para comparar. A comparação aparece quando houver pelo menos um mês inteiro com lançamentos ou importação.</Notice>
                </div>
              ) : (
                <>
                  <div>
                    <p className="text-sm text-muted">{label} em {monthLabel(month)}{c.mode === 'partial' ? ` até o dia ${c.day}` : ''}</p>
                    <p><Money cents={c.currentWithOutside} size="lg" /></p>
                    <p className="mt-1">
                      {c.verdict === 'within' ? (
                        <Pill kind="equal">Dentro da média{c.pct !== null && ` (${c.pct >= 0 ? '+' : ''}${Math.round(c.pct)}%)`}</Pill>
                      ) : (
                        <Pill kind={c.verdict === 'above' ? 'up_bad' : 'down_good'}>
                          <Money cents={Math.abs(c.diff)} /> {c.verdict === 'above' ? 'acima' : 'abaixo'} da sua média
                          {c.pct !== null ? ` (${c.pct > 0 ? '+' : ''}${Math.round(c.pct)}%)` : ' (a média era zero)'}
                        </Pill>
                      )}
                    </p>
                    <p className="mt-2 text-sm text-muted">
                      Média {c.mode === 'partial' ? `até o dia ${c.day} ` : ''}de {c.monthsUsed.length} {c.monthsUsed.length === 1 ? 'mês' : 'meses'} ({[...c.monthsUsed].reverse().map(short).join(', ')}): <Money cents={c.average} />.
                      {c.monthsUsed.length < window && ` Você escolheu ${window}, mas só há ${c.monthsUsed.length} com dados.`}
                    </p>
                    {c.missing.length > 0 && (
                      <p className="text-sm text-warn">Sem dados em {c.missing.map(short).join(', ')}: {c.missing.length === 1 ? 'ficou' : 'ficaram'} fora da média (mês sem importação não é mês sem gasto).</p>
                    )}
                    {c.currentWithOutside !== c.current && (
                      <p className="text-sm text-muted">Inclui <Money cents={c.currentWithOutside - c.current} /> marcados como “fora da média”, que não entram na comparação (comparado: <Money cents={c.current} />).</p>
                    )}
                    {c.projection !== null && (
                      <p className="mt-1 text-sm"><strong>Estimativa</strong> de fechamento do mês: <Money cents={c.projection} /> <span className="text-muted">(o que já foi gasto + o que costuma vir depois deste dia, ou as parcelas já lançadas, o que for maior)</span></p>
                    )}
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    {drivers('O que puxou para cima', c.up, true)}
                    {drivers('O que puxou para baixo', c.down, false)}
                  </div>
                </>
              )}
              <Link to={view === 'me' ? `/lancamentos?mes=${month}` : `/casa?mes=${month}`} className="text-sm font-semibold text-brand underline-offset-2 hover:underline">
                Ver os lançamentos de {monthLabel(month)}
              </Link>
            </Card>
          )}

          {isVisible('custoMes') && (
            <Card aria-labelledby="custo-mes" className="rise flex flex-col gap-3">
              <h2 id="custo-mes" className="text-lg font-bold">{view === 'me' ? 'Meu custo por mês' : 'Custo da Casa por mês'}</h2>
              <ColumnChart
                caption={`${label} por mês, últimos meses e o mês atual até hoje`}
                columns={[
                  ...series.history.map((h) => ({ key: h.month, label: shortMonth(h.month), cents: h.cents, highlight: h.month === month })),
                  { key: monthOf(today), label: shortMonth(monthOf(today)), cents: series.vs.current, highlight: month === monthOf(today), note: 'até hoje' },
                ]}
                average={series.fullAverage !== null ? { cents: series.fullAverage, label: `Média de ${window} meses (mês inteiro)` } : null}
              />
            </Card>
          )}

          {isVisible('rosca') && <Rosca drivers={spent} cats={cats} subtitle={period} />}

          {isVisible('categorias') && (
            <CategoriasDrill drivers={c.status === 'ok' ? c.all : spent} cats={cats} linkOf={listLink} history={history}
              subtitle={c.status === 'ok' && c.mode === 'partial' ? `${monthLabel(month)} até o dia ${c.day}` : monthLabel(month)} />
          )}
        </>
      )}
    </section>
  )
}
