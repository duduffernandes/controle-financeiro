import { Link } from 'react-router'
import { targetBar } from '../../domain/targetBar'
import { costLabel, type CostView } from '../../domain/costView'
import { monthLabel, monthOf, shiftMonth, type YearMonth } from '../../lib/months'
import { ColumnChart } from '../charts'
import { Money } from '../Money'
import { Notice } from '../ui'
import { BarraAlvo } from '../home/Caixa'
import type { Analise } from './useAnalise'
import { Box, Pct, groupInfo, listLink, mon } from './parts'

/** Visão geral: Mês × média, Pra onde foi, Sobra do mês, custo de 12 meses e o que puxou o mês. */
export function VisaoGeral({ a, view, month, today, window }: { a: Analise; view: CostView; month: YearMonth; today: string; window: number }) {
  const { c, cats } = a
  const pctOf = (d: { diff: number; average: number }) => (d.average > 0 ? Math.round((d.diff / d.average) * 100) : null)
  const ups = a.groups.filter((d) => d.average > 0 && d.diff > 0).sort((x, y) => y.diff - x.diff).slice(0, 3)
  const downs = a.groups.filter((d) => d.average > 0 && d.diff < 0).sort((x, y) => x.diff - y.diff).slice(0, 3)
  const current = c.status === 'ok' ? c.current : c.status === 'no-history' ? c.current : 0
  const average = c.status === 'ok' ? c.average : null
  const bar = targetBar(current, average, a.maxSameDay)
  const flow = view === 'house' ? null : a.flowOf([month])[0] ?? null
  const flowAvg = (() => {
    if (view === 'house') return null
    const prev = a.flowOf(Array.from({ length: window }, (_, i) => shiftMonth(month, -(i + 1)))).filter((f) => f.savedPct !== null)
    return prev.length > 0 ? Math.round(prev.reduce((s, f) => s + (f.savedPct ?? 0), 0) / prev.length) : null
  })()
  const tone = bar.tone === 'ok' ? 'ok' : bar.tone === 'warn' ? 'warn' : 'bad'

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <Box id="an-media" title="Mês × média" icon="sliders">
          {c.status === 'future' ? <p className="text-sm text-muted">Mês ainda não começou.</p> : (
            <>
              <div>
                <p className="leading-none"><Money cents={c.status === 'ok' ? c.currentWithOutside : current} size="tile" /></p>
                <p className="mt-1 text-sm text-muted">{costLabel(view)} {a.isCurrent ? `até o dia ${a.day}` : `em ${mon(month)}`}</p>
              </div>
              {c.status === 'ok' ? (
                <>
                  <BarraAlvo bar={bar} label={`${costLabel(view)} contra a média`} />
                  <p className="text-sm text-muted">
                    {bar.tone === 'ok' ? 'Abaixo da média' : bar.tone === 'warn' ? 'Passou a média' : 'Passou o maior valor'} (<Money cents={c.average} /> em {c.monthsUsed.length} {c.monthsUsed.length === 1 ? 'mês' : 'meses'}{c.mode === 'partial' ? `, até o dia ${String(c.day)}` : ''})
                    {bar.tone === 'warn' && ' · alvo agora é o máximo'}
                  </p>
                  {c.currentWithOutside !== c.current && (
                    <p className="text-xs text-muted">Inclui <Money cents={c.currentWithOutside - c.current} /> “fora da média”, que não entram na comparação.</p>
                  )}
                  {c.projection !== null && <p className="text-xs text-muted">Estimativa para o mês inteiro: <Money cents={c.projection} /></p>}
                  {(ups[0] || downs[0]) && (
                    <div className="grid grid-cols-2 gap-2">
                      {ups[0] && <Chip label="Mais acima" name={groupInfo(cats, ups[0].categoryId).name} pct={pctOf(ups[0])} />}
                      {downs[0] && <Chip label="Mais abaixo" name={groupInfo(cats, downs[0].categoryId).name} pct={pctOf(downs[0])} />}
                    </div>
                  )}
                </>
              ) : <Notice>Ainda não há um mês completo antes deste para comparar.</Notice>}
            </>
          )}
        </Box>

        <OndeFoi groups={a.spentGroups} cats={cats} view={view} month={month} subtitle={`${monthLabel(month)}${a.isCurrent ? ' até hoje' : ''}`} />

        {flow ? (
          <Box id="an-sobra" title="Sobra do mês" icon="coins" note="das suas contas">
            {flow.saved === null ? <p className="text-sm text-muted">Nenhum lançamento nas contas neste mês.</p> : (
              <>
                <p className={`leading-none ${flow.saved < 0 ? 'text-bad' : 'text-ok'}`}><Money cents={flow.saved} size="tile" signed={flow.saved < 0} /></p>
                <div className="grid grid-cols-2 gap-2">
                  <Link to={`/lancamentos?origem=conta&mes=${month}`} className="flex flex-col rounded-2xl bg-ok-bg px-3 py-2 text-ok hover:brightness-105">
                    <span className="text-xs font-semibold">Entrou</span><Money cents={flow.income ?? 0} className="font-bold" />
                  </Link>
                  <Link to={`/lancamentos?origem=conta&mes=${month}`} className="flex flex-col rounded-2xl bg-bad-bg px-3 py-2 text-bad hover:brightness-105">
                    <span className="text-xs font-semibold">Saiu</span><Money cents={flow.spending ?? 0} className="font-bold" />
                  </Link>
                </div>
                <p className="text-sm text-muted">
                  {flow.savedPct === null ? 'Nada entrou ainda.' : `Você guardou ${String(flow.savedPct).replace('.', ',')}% do que entrou`}
                  {flowAvg !== null && ` · média ${flowAvg}%`}
                </p>
              </>
            )}
          </Box>
        ) : (
          <Box id="an-sobra" title="Sobra do mês" icon="coins">
            <p className="text-sm text-muted">Na visão Casa não há entradas: a sobra é das contas de cada um. Escolha Meu ou Tudo.</p>
          </Box>
        )}
      </div>

      <Box id="an-custo" title={`${costLabel(view)} por mês · últimos 12 meses`} icon="chart" note="toque numa barra para ver os lançamentos">
        <ColumnChart labels height={190} caption={`${costLabel(view)} em cada um dos últimos 12 meses`}
          columns={a.costMonths.map((m) => ({
            key: m.month, label: mon(m.month), cents: m.cents, href: listLink(view, m.month),
            highlight: m.month === month, ...(m.month === month ? { tone } : {}),
            ...(m.month === monthOf(today) ? { note: 'até hoje' } : {}),
          }))}
          average={a.fullAverage !== null ? { cents: a.fullAverage, label: `Média de ${a.fullAvgMonths} ${a.fullAvgMonths === 1 ? 'mês' : 'meses'} inteiros` } : null} />
      </Box>

      <Box id="an-puxou" title="O que puxou o mês" icon="trendingUp" note={c.status === 'ok' && c.mode === 'partial' ? `comparado até o dia ${String(c.day)}` : undefined}>
        {c.status !== 'ok' ? <p className="text-sm text-muted">Aparece quando houver um mês completo antes deste.</p> : (
          <div className="grid gap-4 md:grid-cols-2">
            <Drivers title="Acima da média" list={ups} pctOf={pctOf} cats={cats} view={view} month={month} />
            <Drivers title="Abaixo da média" list={downs} pctOf={pctOf} cats={cats} view={view} month={month} />
          </div>
        )}
      </Box>
    </div>
  )
}

function Chip({ label, name, pct }: { label: string; name: string; pct: number | null }) {
  return (
    <p className="flex min-w-0 flex-col rounded-2xl bg-card2 px-3 py-2 text-xs">
      <span className="text-muted">{label}</span>
      <span className="truncate font-semibold">{name} <Pct pct={pct} /></span>
    </p>
  )
}

function Drivers({ title, list, pctOf, cats, view, month }: {
  title: string; list: { categoryId: string | null; current: number; diff: number; average: number }[]
  pctOf: (d: { diff: number; average: number }) => number | null; cats: Parameters<typeof groupInfo>[0]; view: CostView; month: YearMonth
}) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 border-b border-line pb-1 text-xs font-bold uppercase tracking-wide text-muted">{title}</h3>
      {list.length === 0 ? <p className="py-2 text-sm text-muted">Nenhuma categoria.</p> : (
        <ul className="divide-y divide-line">
          {list.map((d) => (
            <li key={d.categoryId ?? 'none'}>
              <Link to={listLink(view, month, d.categoryId)} className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_4rem] items-center gap-3 rounded-lg px-1 text-sm hover:bg-card2">
                <span className="truncate font-semibold">{groupInfo(cats, d.categoryId).name}</span>
                <Money cents={d.current} className="font-semibold" />
                <Pct pct={pctOf(d)} className="text-right" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Pra onde foi: rosca pequena com os 5 maiores grupos e "Outras"; cada nome abre os lançamentos. */
function OndeFoi({ groups, cats, view, month, subtitle }: {
  groups: { categoryId: string | null; current: number }[]; cats: Parameters<typeof groupInfo>[0]; view: CostView; month: YearMonth; subtitle: string
}) {
  const items = groups.filter((g) => g.current > 0)
  const total = items.reduce((t, g) => t + g.current, 0)
  const top = items.slice(0, 5)
  const rest = total - top.reduce((t, g) => t + g.current, 0)
  const slices = [...top.map((g) => ({ ...groupInfo(cats, g.categoryId), id: g.categoryId, cents: g.current })), ...(rest > 0 ? [{ name: 'Outras', icon: 'dots', color: 'slate', id: undefined, cents: rest }] : [])]
  const R = 42
  const C = 2 * Math.PI * R
  let acc = 0
  return (
    <Box id="an-onde" title="Pra onde foi o dinheiro" icon="pie" note={subtitle}>
      {total === 0 ? <p className="text-sm text-muted">Nenhum gasto neste mês ainda.</p> : (
        <div className="flex min-w-0 items-center gap-4">
          <svg viewBox="0 0 110 110" width="110" height="110" aria-hidden="true" className="shrink-0 -rotate-90">
            {slices.map((sl) => {
              const len = (sl.cents / total) * C
              const el = <circle key={sl.name} data-color={sl.color} cx="55" cy="55" r={R} fill="none" strokeWidth="16"
                stroke="var(--dot-fg)" strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-acc} />
              acc += len
              return el
            })}
          </svg>
          <ul className="flex min-w-0 flex-1 flex-col text-sm">
            {slices.map((sl) => (
              <li key={sl.name}>
                <Link to={listLink(view, month, sl.id)} className="flex min-h-8 items-center gap-2 rounded-lg px-1 hover:bg-card2">
                  <span aria-hidden="true" data-color={sl.color} className="size-2.5 shrink-0 rounded-sm bg-[var(--dot-fg)]" />
                  <span className="min-w-0 flex-1 truncate">{sl.name}</span>
                  <span className="num font-semibold">{Math.round((sl.cents / total) * 100)}%</span>
                  <span className="sr-only">: <Money cents={sl.cents} /></span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {total > 0 && <p className="text-xs text-muted">Total <Money cents={total} className="font-semibold text-ink" /></p>}
    </Box>
  )
}
