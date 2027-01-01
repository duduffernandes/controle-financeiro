import { Link } from 'react-router'
import { displayName } from '../../domain/cleanName'
import { targetBar } from '../../domain/targetBar'
import { monthLabel, type YearMonth, monthsText } from '../../lib/months'
import { ColumnChart } from '../charts'
import { BarraAlvo } from '../home/Caixa'
import { CategoryIcon } from '../CategoryIcon'
import { Icon } from '../icons'
import { Money } from '../Money'
import { Button, Info, Vazio, vazioLink } from '../ui'
import { Badge, Panel, Tile, Tiles } from '../plan/parts'
import type { CasaData } from './useCasa'

const SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const mon = (m: YearMonth) => SHORT[Number(m.slice(5, 7)) - 1] ?? ''

/** Casa › Resumo: total × média, quem pagou, acerto do mês, precisa de atenção, por categoria e os meses do "Comparar com". */
export function Resumo({ d, month, go }: { d: CasaData; month: YearMonth; go: (p: Record<string, string | null>) => void }) {
  const { stats, summary, pending, a, b, name, owesText, openMonths, disputed, counts, categories, inMonth } = d
  const bar = targetBar(stats.total, stats.average, stats.max)
  const total = summary.paidA + summary.paidB
  const pctA = total > 0 ? Math.round((summary.paidA / total) * 100) : 50
  const commented = inMonth.filter((e) => (counts?.get(e.transaction_id)?.total ?? 0) > 0).length
  const cat = (id: string | null) => categories.find((c) => c.id === id)
  const maxCat = Math.max(1, ...stats.byCategory.map((c) => c.cents))
  const Name = (id: string) => { const n = name(id); return n === 'você' ? 'Você' : n }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <div className="order-2 md:order-none">
          <Panel id="total-casa" title="Gastos da casa" icon="house" note={stats.pct !== null && Math.abs(stats.pct) > 5 ? `${stats.pct > 0 ? '+' : '−'}${Math.abs(stats.pct)}% vs média` : undefined}>
            <p className="num text-3xl font-extrabold"><Money cents={stats.total} /></p>
            <BarraAlvo bar={bar} label={`Gastos da casa em ${monthLabel(month)}`} />
            <p className="text-xs text-muted">
              {stats.average !== null ? <>Média <Money cents={stats.average} />{stats.max !== null && <> · máx <Money cents={stats.max} /></>}</> : 'Sem meses anteriores para comparar.'}
            </p>
            <Tiles>
              <Tile label="vs média" tone={stats.pct === null || Math.abs(stats.pct) <= 5 ? undefined : stats.pct > 0 ? 'warn' : 'ok'}>
                {stats.pct === null ? '—' : Math.abs(stats.pct) <= 5 ? '= média' : `${stats.pct > 0 ? '↑' : '↓'} ${Math.abs(stats.pct)}%`}
              </Tile>
              <Tile label="Lançamentos">{stats.count}</Tile>
            </Tiles>
          </Panel>
        </div>

        <div className="order-3 md:order-none">
          <Panel id="quem-pagou" title="Quem pagou" icon="users">
            <Tiles>
              <Tile label={`${Name(a)} pagou`}><Money cents={summary.paidA} /></Tile>
              <Tile label={`${Name(b)} pagou`}><Money cents={summary.paidB} /></Tile>
            </Tiles>
            <div role="img" aria-label={`${Name(a)} pagou ${pctA}% e ${name(b)} ${100 - pctA}%`} className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              <span className="bg-brand" style={{ width: `${pctA}%` }} />
              <span className="flex-1 bg-chart" />
            </div>
            <p className="text-xs text-muted">{Name(a)} {pctA}% · {name(b)} {100 - pctA}% · o certo é 50% cada</p>
          </Panel>
        </div>

        <div className="order-4 md:order-none">
          <Panel id="acerto-mes" title="Acerto do mês" icon="coins">
            <p className="text-sm text-muted">{owesText(summary.owed)}</p>
            <p className="num text-3xl font-extrabold text-ok"><Money cents={Math.abs(summary.owed)} /></p>
            <Tiles>
              <Tile label="Pendente total" tone={pending.total !== 0 ? 'warn' : undefined}><Money cents={Math.abs(pending.total)} /></Tile>
              <Tile label="Meses abertos">{openMonths.length}</Tile>
            </Tiles>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => go({ aba: 'acerto', pix: '1' })}>Registrar Pix de acerto</Button>
              <Button variant="ghost" onClick={() => go({ aba: 'acerto' })}>Ver a conta</Button>
            </div>
          </Panel>
        </div>

        <div className="order-1 md:order-none">
          <Panel id="atencao" title="Precisa de atenção" icon="risk">
            {disputed.length === 0 && openMonths.length === 0 && commented === 0 ? <p className="text-sm text-muted">Tudo certo por aqui.</p> : (
              <ul className="flex flex-col gap-2 text-sm">
                {disputed.map((e) => (
                  <li key={e.transaction_id} className="flex flex-col gap-1 rounded-2xl bg-warn-bg p-3">
                    <span><strong>{Name(counts?.get(e.transaction_id)?.disputedBy ?? '')} contestou</strong> “{displayName(e.description)}” de <Money cents={e.amount_cents} /></span>
                    <Link to={`/casa?aba=lancamentos&mes=${e.date.slice(0, 7)}&gasto=${e.transaction_id}`} className="w-fit font-semibold text-brand underline-offset-2 hover:underline">
                      Ver conversa<span className="sr-only">: {e.description}</span>
                    </Link>
                  </li>
                ))}
                {openMonths.slice(0, 2).map((m) => (
                  <li key={m} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-warn-bg p-3">
                    <span>{monthLabel(m)} ainda não foi fechado</span>
                    <button type="button" className="min-h-11 font-semibold text-brand underline-offset-2 hover:underline" onClick={() => go({ aba: 'acerto' })}>Fechar<span className="sr-only"> {monthLabel(m)}</span></button>
                  </li>
                ))}
                {commented > 0 && (
                  <li className="flex items-center gap-2 rounded-2xl bg-card2 p-3"><Icon name="info" size={16} className="shrink-0 text-muted" />
                    {commented} {commented === 1 ? 'lançamento com comentário' : 'lançamentos com comentário'} neste mês
                  </li>
                )}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel id="por-categoria" title="Por categoria" icon="pie" note={<Link to={`/casa?aba=lancamentos&mes=${month}`} className="font-semibold text-brand">Ver lançamentos ›</Link>}>
          {stats.byCategory.length === 0 ? <Vazio icon="house" action={<Link to="/novo?casa=1" className={vazioLink}>+ Lançar gasto da casa</Link>}>Nenhum gasto da casa neste mês.</Vazio> : (
            <ul className="flex flex-col divide-y divide-line">
              {stats.byCategory.map((c) => {
                const info = cat(c.categoryId)
                const tone = c.average === null || c.cents <= c.average ? 'bg-ok' : c.cents <= c.average * 1.2 ? 'bg-warn' : 'bg-bad'
                return (
                  <li key={c.categoryId ?? 'none'}>
                    <Link to={`/casa?aba=lancamentos&mes=${month}&categoria=${c.categoryId ?? 'none'}`}
                      className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2 hover:bg-card2 sm:grid-cols-[auto_minmax(0,10rem)_minmax(0,1fr)_auto]">
                      <CategoryIcon categoryId={c.categoryId} size={32} />
                      <span className="truncate font-semibold">{info?.name ?? 'Sem categoria'}</span>
                      <span className="order-last col-span-3 h-2 rounded-full bg-card2 sm:order-none sm:col-span-1" aria-hidden="true">
                        <span className={`block h-2 rounded-full ${tone}`} style={{ width: `${Math.max(3, (c.cents / maxCat) * 100)}%` }} />
                      </span>
                      <span className="text-right">
                        <Money cents={c.cents} className="font-semibold" />
                        <span className="block text-xs text-muted">{c.average !== null ? <>Média <Money cents={c.average} /></> : 'Novo'}</span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
        <div className="flex min-w-0 flex-col gap-4">
          <Panel id="seis-meses" title={`Últimos ${monthsText(stats.last6.length)}`} icon="chart">
            <ColumnChart labels height={180} caption={`Gastos da casa nos últimos ${monthsText(stats.last6.length)}`}
              average={stats.average !== null ? { cents: stats.average, label: 'média' } : null}
              columns={stats.last6.map((m) => ({
                key: m.month, label: mon(m.month), cents: m.cents, href: `/casa?aba=lancamentos&mes=${m.month}`,
                tone: m.month === month ? bar.tone : 'chart',
              }))} />
          </Panel>
          <Info sobre="da tela Casa">
            Tudo que um de vocês marca como <strong>Casa</strong> aparece aqui para os dois. O acerto divide 50/50: quem pagou mais recebe a diferença.
            A média é dos meses anteriores com gastos da casa (no mês em andamento, até o mesmo dia).
          </Info>
          {pending.total === 0 && summary.owed === 0 && <Badge tone="ok">Contas em dia</Badge>}
        </div>
      </div>
    </div>
  )
}
