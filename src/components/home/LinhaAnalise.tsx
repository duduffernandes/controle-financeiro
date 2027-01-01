import type { ReactNode } from 'react'
import { EARLY_DAYS, isEarlyInMonth } from '../../domain/monthVs'
import { Link } from 'react-router'
import type { Driver } from '../../domain/average'
import { costLabel, viewName, type CostView } from '../../domain/costView'
import type { IndicatorKind } from '../../domain/indicators'
import { columnTones } from '../../domain/columnTones'
import { targetBar } from '../../domain/targetBar'
import { topShares, topVariations } from '../../domain/variations'
import { monthLabel, monthOf, type YearMonth, monthsText } from '../../lib/months'
import { usePrefs } from '../../lib/PrefsContext'
import type { Slide } from '../Carrossel'
import { CategoryDot } from '../CategoryIcon'
import { ColumnChart } from '../charts'
import { Money } from '../Money'
import { Esqueleto, Pill } from '../ui'
import { OndeFoi, Pct, groupInfo, listLink, mon } from '../analise/parts'
import { useAnalise } from '../analise/useAnalise'
import { BarraAlvo, Bloco, Caixa, FitArea, LinhaInicio, Valor } from './Caixa'

/** Selo "+12% vs média": ±5% = dentro da média; gasto subir é ruim. */
export function vsPill(current: number, average: number): { kind: IndicatorKind; text: string; sr: string } | null {
  if (average <= 0) return current > 0 ? { kind: 'equal', text: 'Novo', sr: 'sem média anterior' } : null
  const pct = Math.round(((current - average) / average) * 100)
  if (Math.abs(pct) <= 5) return { kind: 'equal', text: 'Dentro da média', sr: '' }
  return pct > 0 ? { kind: 'up_bad', text: `+${pct}% vs média`, sr: 'acima da média' } : { kind: 'down_good', text: `${pct}% vs média`, sr: 'abaixo da média' }
}

function SelPill({ current, average, amount = false }: { current: number; average: number; amount?: boolean }) {
  const p = vsPill(current, average)
  if (!p) return null
  // Mês × média: mostra também quanto passou (ou ficou abaixo) da média
  const diff = current - average
  const showAmount = amount && average > 0 && p.kind !== 'equal' && diff !== 0
  return (
    <Pill kind={p.kind}>
      {p.text}{showAmount && <> · <Money cents={Math.abs(diff)} /> {diff > 0 ? 'acima' : 'abaixo'}</>}
      {p.sr && <span className="sr-only"> ({p.sr})</span>}
    </Pill>
  )
}

const pctOf = (d: Driver) => (d.average > 0 ? Math.round((d.diff / d.average) * 100) : null)
const pctText = (p: number | null) => (p === null ? 'Novo' : `${p > 0 ? '+' : '−'}${Math.abs(p)}%`)

/**
 * Linha "Análise rápida" do Início (desenho aprovado): Mês × média (barra com alvo, Mais acima/Mais abaixo),
 * custo por mês (Maior/Menor/Média), Pra onde foi (6 maiores grupos) e Categorias × média (6 maiores variações).
 * Mesmas contas da tela Análise (`useAnalise`); a versão completa fica lá ou no "Ver detalhes".
 */
export function LinhaAnalise({ meId, today, month }: { meId: string; today: string; month: YearMonth }) {
  const { prefs } = usePrefs()
  const view: CostView = prefs.averageView
  const a = useAnalise(meId, view, month, today, prefs.averageWindow)
  const analiseLink = { to: month === monthOf(today) ? '/analise' : `/analise?mes=${month}`, text: 'Ver tudo em Análise' }

  if (a.loading) {
    return (
      <section aria-labelledby="analise-carregando" className="flex min-w-0 flex-col gap-2">
        <h2 id="analise-carregando" className="text-lg font-bold">Análise rápida</h2>
        <Esqueleto linhas={3} />
      </section>
    )
  }

  const { c, cats } = a
  const tag = <span className="rounded-full bg-card2 px-2.5 py-0.5 text-xs font-semibold text-muted">{viewName(view)}</span>
  const when = a.isCurrent ? `até o dia ${a.day}` : `em ${monthLabel(month).toLowerCase()}`
  const slides: Slide[] = []

  // 1. Mês × média
  if (c.status !== 'future') {
    const current = c.current
    const average = c.status === 'ok' ? c.average : null
    const bar = targetBar(current, average, a.maxSameDay)
    const ups = a.groups.filter((d) => d.average > 0 && d.diff > 0).sort((x, y) => y.diff - x.diff)
    const downs = a.groups.filter((d) => d.average > 0 && d.diff < 0).sort((x, y) => x.diff - y.diff)
    const up = ups[0]
    // Até o dia 5 a comparação "até o mesmo dia" exagera: não compara (opção A, 02/01/27)
    const early = isEarlyInMonth(today, a.isCurrent) && current > 0
    const down = downs[0]
    slides.push({ key: 'media', name: 'Mês × média', node: (
      <Caixa id="cx-media" icon="sliders" title="Mês contra a média" badge={tag} detailsTitle="O que puxou o mês"
        details={c.status === 'ok' ? <Puxou ups={ups.slice(0, 5)} downs={downs.slice(0, 5)} view={view} month={month} cats={cats}
          note={<>Média de <Money cents={c.average} /> em {c.monthsUsed.length} {c.monthsUsed.length === 1 ? 'mês' : 'meses'} ({[...c.monthsUsed].reverse().map(mon).join(', ')}){c.mode === 'partial' ? `, até o dia ${String(c.day)}` : ''}.
            {c.projection !== null && <> Estimativa para o mês inteiro: <Money cents={c.projection} />.</>}
            {c.currentWithOutside !== c.current && <> Inclui <Money cents={c.currentWithOutside - c.current} /> “fora da média”, que não entram na comparação.</>}</>} /> : undefined}>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Valor cents={c.status === 'ok' ? c.currentWithOutside : current} />
            {a.isCurrent && current === 0 ? <span className="text-sm font-semibold text-muted">Sem gastos ainda este mês</span>
              : early ? <span className="text-sm font-semibold text-muted">Cedo para comparar</span>
                : average !== null && <SelPill current={current} average={average} amount />}
          </div>
          <p className="mt-2 text-sm text-muted">{costLabel(view)} {when}</p>
        </div>
        {early ? <p className="text-sm text-muted">A comparação com a média começa no dia {EARLY_DAYS + 1}: com poucos dias, uma compra já pareceria um recorde.</p>
          : c.status === 'ok' ? (
          <>
            <BarraAlvo bar={bar} label={`${costLabel(view)} contra a média`} />
            <p className="text-sm text-muted">
              {bar.tone === 'ok' ? <>Abaixo da média (<Money cents={c.average} />)</>
                : bar.tone === 'warn' ? <>Passou a média (<Money cents={c.average} />) · alvo agora é o máximo</>
                  : <>Passou o máximo anterior{a.maxSameDay !== null && <> (<Money cents={a.maxSameDay} />)</>}{a.isCurrent ? ' · segue até fechar o mês' : ''}</>}
            </p>
            {(up || down) && !(a.isCurrent && current === 0) && (
              <div className="grid grid-cols-2 gap-2">
                {up && <Bloco label={`↑ Mais acima · ${pctText(pctOf(up))}`} text={groupInfo(cats, up.categoryId).name} tone="bad" to={listLink(view, month, up.categoryId)} />}
                {down && <Bloco label={`↓ Mais abaixo · ${pctText(pctOf(down))}`} text={groupInfo(cats, down.categoryId).name} tone="ok" to={listLink(view, month, down.categoryId)} />}
              </div>
            )}
          </>
        ) : <p className="text-sm text-muted">Ainda não há um mês completo antes deste para comparar.</p>}
      </Caixa>
    ) })
  }

  // 2. Custo por mês (os N meses do "Comparar com" + o mês; Maior/Menor/Média)
  const six = a.costMonths
  const withData = six.filter((m): m is { month: YearMonth; cents: number } => m.cents !== null)
  const hi = withData.reduce<typeof withData[number] | null>((b, m) => (b === null || m.cents > b.cents ? m : b), null)
  const lo = withData.reduce<typeof withData[number] | null>((b, m) => (b === null || m.cents < b.cents ? m : b), null)
  const avgLabel = a.fullAverage !== null ? { cents: a.fullAverage, label: `Média de ${a.fullAvgMonths} ${a.fullAvgMonths === 1 ? 'mês' : 'meses'} inteiros` } : null
  // Cores pela regra da barra com alvo: verde até a média, laranja acima, vermelho no maior mês
  const toneOf = (list: { month: YearMonth; cents: number | null }[]) => columnTones(list.map((m) => ({ key: m.month, cents: m.cents })), a.fullAverage)
  const sixTones = toneOf(six)
  const allTones = toneOf(a.costMonths)
  const maxOf = (t: ReturnType<typeof toneOf>) => (t.maxCents !== null ? { cents: t.maxCents, label: 'Maior mês' } : null)
  const col = (tones: ReturnType<typeof toneOf>) => (m: { month: YearMonth; cents: number | null }) => {
    const tone = tones.tones[m.month]
    return {
      key: m.month, label: mon(m.month), cents: m.cents, href: listLink(view, m.month), highlight: m.month === month,
      ...(tone ? { tone } : {}),
      ...(m.month === monthOf(today) ? { note: 'até hoje' } : {}),
    }
  }
  slides.push({ key: 'custoMes', name: 'Por mês', node: (
    <Caixa id="cx-custo" icon="chart" title={`${costLabel(view)} por mês`} badge={tag} detailsTitle={`${costLabel(view)} · últimos ${monthsText(six.length)}`}
      details={<ColumnChart labels height={200} caption={`${costLabel(view)} em cada um dos últimos ${monthsText(six.length)}`} columns={a.costMonths.map(col(allTones))} average={avgLabel} max={maxOf(allTones)} legend={allTones.maxCents !== null || Object.keys(allTones.tones).length > 0} />}>
      <ColumnChart height={130} caption={`${costLabel(view)} nos últimos ${monthsText(six.length)}`} columns={six.map(col(sixTones))} average={avgLabel} max={maxOf(sixTones)} legend={Object.keys(sixTones.tones).length > 0} />
      {withData.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {hi && <Bloco label={`↑ Maior · ${mon(hi.month)}`} cents={hi.cents} tone="bad" />}
          {lo && <Bloco label={`↓ Menor · ${mon(lo.month)}`} cents={lo.cents} tone="ok" />}
          {a.fullAverage !== null && <Bloco label="Média" cents={a.fullAverage} />}
        </div>
      )}
    </Caixa>
  ) })

  // 3. Pra onde foi (6 maiores grupos)
  const spent = a.spentGroups.filter((g) => g.current > 0)
  const total = spent.reduce((s, g) => s + g.current, 0)
  const top = topShares(spent, 6)
  slides.push({ key: 'rosca', name: 'Pra onde foi', node: (
    <Caixa id="cx-onde" icon="pie" title="Pra onde foi" badge={tag} detailsTitle="Pra onde foi o dinheiro"
      details={top.length > 0 ? <OndeFoi id="cx-onde-det" linkOf={(id) => listLink(view, month, id)} groups={a.spentGroups} cats={cats} subtitle={`${monthLabel(month)}${a.isCurrent ? ' até hoje' : ''}`} /> : undefined}>
      {top.length === 0 ? <p className="text-sm text-muted">Nenhum gasto neste mês.</p> : (
        <FitArea total={spent.length} rowRem={3.25}>{(n) => {
          const shown = top.slice(0, n)
          const restN = spent.length - shown.length
          const restCents = total - shown.reduce((s, g) => s + g.current, 0)
          return (<>
        <ul className="flex flex-col gap-2">
          {shown.map((d) => {
            const g = groupInfo(cats, d.categoryId)
            return (
              <li key={d.categoryId ?? 'none'} data-fit-row>
                <Link to={listLink(view, month, d.categoryId)} className="flex min-h-11 items-center gap-3 rounded-xl px-1 hover:bg-card2">
                  <CategoryDot icon={g.icon} color={g.color} size={30} />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate font-semibold">{g.name}</span>
                      <span className="shrink-0 whitespace-nowrap"><Money cents={d.current} className="font-bold" /> <span className="text-xs text-muted">{Math.round((d.current / total) * 100)}%</span></span>
                    </span>
                    <span className="h-1.5 rounded-full bg-card2" aria-hidden="true">
                      <span data-color={g.color} className="block h-full rounded-full bg-[var(--dot-fg)]" style={{ width: `${Math.min(100, (d.current / (top[0]?.current ?? 1)) * 100)}%` }} />
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
        {restN > 0 && <p className="mt-2 pl-12 text-xs text-muted">+{restN} {restN === 1 ? 'grupo' : 'grupos'}: <Money cents={restCents} /></p>}
          </>)
        }}</FitArea>
      )}
    </Caixa>
  ) })

  // 4. Categorias × média (6 maiores variações)
  const vars = topVariations(a.groups, 6)
  const varsTotal = a.groups.filter((d) => d.current > 0 || d.average > 0).length
  slides.push({ key: 'categorias', name: 'Categorias × média', node: (
    <Caixa id="cx-categorias" icon="trendingUp" title="Categorias contra a média" badge={tag}
      footer={<Link to={`/analise?aba=categorias${month === monthOf(today) ? '' : `&mes=${month}`}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline-offset-2 hover:underline">Ver detalhes<span className="sr-only"> de Categorias contra a média</span> ›</Link>}>
      {a.isCurrent && c.status !== 'future' && c.current === 0
        ? <p className="text-sm text-muted">Sem gastos ainda este mês. A comparação aparece depois do 1º gasto.</p>
        : isEarlyInMonth(today, a.isCurrent) ? <p className="text-sm text-muted">Cedo para comparar: as categorias contra a média aparecem a partir do dia {EARLY_DAYS + 1}.</p>
        : vars.length === 0 ? <p className="text-sm text-muted">Nenhum gasto para comparar.</p> : (
        <FitArea total={vars.length} rowRem={3.5}>{(n) => {
          const restN = varsTotal - n
          return (<>
        <ul className="flex flex-col divide-y divide-line">
          {vars.slice(0, n).map((d) => {
            const g = groupInfo(cats, d.categoryId)
            return (
              <li key={d.categoryId ?? 'none'} data-fit-row>
                <Link to={listLink(view, month, d.categoryId)} className="flex min-h-12 items-center gap-3 rounded-xl px-1 py-1 hover:bg-card2">
                  <CategoryDot icon={g.icon} color={g.color} size={30} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">{g.name}</span>
                    <span className="text-xs text-muted">Média <Money cents={d.average} /></span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Money cents={d.current} className="text-sm font-bold" />
                    <SelPill current={d.current} average={d.average} />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
        {restN > 0 && <p className="mt-2 pl-12 text-xs text-muted">+{restN} {restN === 1 ? 'grupo' : 'grupos'} em Ver detalhes</p>}
          </>)
        }}</FitArea>
      )}
    </Caixa>
  ) })

  return <LinhaInicio id="analise" title="Análise rápida" link={analiseLink} slides={slides} label="Gráficos da análise rápida" />
}

/** "Ver detalhes" do Mês × média: as categorias que mais subiram e desceram, com link para os lançamentos. */
function Puxou({ ups, downs, view, month, cats, note }: {
  ups: Driver[]; downs: Driver[]; view: CostView; month: YearMonth; cats: Parameters<typeof groupInfo>[0]; note: ReactNode
}) {
  const list = (title: string, items: Driver[]) => (
    <div className="min-w-0">
      <h3 className="mb-1 border-b border-line pb-1 text-xs font-bold tracking-wide text-muted">{title}</h3>
      {items.length === 0 ? <p className="py-2 text-sm text-muted">Nenhuma categoria.</p> : (
        <ul className="divide-y divide-line">
          {items.map((d) => (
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
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">{note}</p>
      {list('Acima da média', ups)}
      {list('Abaixo da média', downs)}
    </div>
  )
}
