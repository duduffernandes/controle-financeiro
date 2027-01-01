import { Link } from 'react-router'
import { EARLY_DAYS, isEarlyInMonth } from '../../domain/monthVs'
import { targetBar } from '../../domain/targetBar'
import { costLabel, type CostView } from '../../domain/costView'
import { monthLabel, monthOf, shiftMonth, type YearMonth, monthsText } from '../../lib/months'
import { ColumnChart } from '../charts'
import { Money } from '../Money'
import { Notice, Vazio } from '../ui'
import { BarraAlvo } from '../home/Caixa'
import type { Analise } from './useAnalise'
import { Box, OndeFoi, Pct, groupInfo, listLink, mon } from './parts'

/** Visão geral: Mês × média, Pra onde foi, Sobra do mês, custo dos meses do "Comparar com" e o que puxou o mês. */
export function VisaoGeral({ a, view, month, today, window }: { a: Analise; view: CostView; month: YearMonth; today: string; window: number }) {
  const { c, cats } = a
  // Até o dia 5 não compara (opção A do Eduardo, 02/01/27)
  const early = isEarlyInMonth(today, a.isCurrent) && c.status !== 'future' && c.current > 0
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
              {early ? <Notice>Cedo para comparar: a comparação com a média começa no dia {EARLY_DAYS + 1}. Com poucos dias, uma compra já pareceria um recorde.</Notice>
                : c.status === 'ok' ? (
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
                  {(ups[0] || downs[0]) && !(a.isCurrent && current === 0) && (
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

        <OndeFoi linkOf={(id) => listLink(view, month, id)} groups={a.spentGroups} cats={cats} subtitle={`${monthLabel(month)}${a.isCurrent ? ' até hoje' : ''}`} />

        {flow ? (
          <Box id="an-sobra" title="Sobra do mês" icon="coins" note="Das suas contas">
            {flow.saved === null ? <Vazio icon="bank">Nenhum lançamento nas contas neste mês.</Vazio> : (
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

      <Box id="an-custo" title={`${costLabel(view)} por mês · últimos ${monthsText(a.costMonths.length)}`} icon="chart" note="Toque numa barra para ver os lançamentos">
        <ColumnChart labels height={190} caption={`${costLabel(view)} em cada um dos últimos ${monthsText(a.costMonths.length)}`}
          columns={a.costMonths.map((m) => ({
            key: m.month, label: mon(m.month), cents: m.cents, href: listLink(view, m.month),
            highlight: m.month === month, ...(m.month === month ? { tone } : {}),
            ...(m.month === monthOf(today) ? { note: 'até hoje' } : {}),
          }))}
          average={a.fullAverage !== null ? { cents: a.fullAverage, label: `Média de ${a.fullAvgMonths} ${a.fullAvgMonths === 1 ? 'mês' : 'meses'} inteiros` } : null} />
      </Box>

      <Box id="an-puxou" title="O que puxou o mês" icon="trendingUp" note={c.status === 'ok' && c.mode === 'partial' ? `comparado até o dia ${String(c.day)}` : undefined}>
        {early ? <p className="text-sm text-muted">Cedo para comparar: aparece a partir do dia {EARLY_DAYS + 1}.</p>
          : c.status !== 'ok' ? <p className="text-sm text-muted">Aparece quando houver um mês completo antes deste.</p> : (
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
      <h3 className="mb-1 border-b border-line pb-1 text-xs font-bold tracking-wide text-muted">{title}</h3>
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
