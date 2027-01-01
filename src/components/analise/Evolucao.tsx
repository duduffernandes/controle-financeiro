import { monthsBack } from '../../domain/analysis'
import { monthLabel, monthOf, type YearMonth, monthsText } from '../../lib/months'
import { ColumnChart } from '../charts'
import { Money } from '../Money'
import { Notice } from '../ui'
import type { Analise } from './useAnalise'
import { Box, mon } from './parts'

/** 'inicio' = os N meses do "Comparar com" + o mês (padrão); 6, 12 e Tudo só nesta tela. */
export type Periodo = 'inicio' | '6' | '12' | 'tudo'
export const PERIODOS: readonly Periodo[] = ['inicio', '6', '12', 'tudo']

/** Evolução das contas (corrente e dinheiro): entradas, saídas, sobra, % guardado e saldo no fim de cada mês. */
export function Evolucao({ a, month, today, periodo, onPeriodo, window }: {
  a: Analise; month: YearMonth; today: string; periodo: Periodo; onPeriodo: (p: Periodo) => void; window: number
}) {
  if (!a.hasAccounts || a.firstData === null) {
    return <Notice>A evolução aparece depois que você cadastrar a conta corrente e importar o primeiro extrato.</Notice>
  }
  const span = (() => {
    if (periodo === 'inicio') return window + 1
    if (periodo !== 'tudo') return Number(periodo)
    const [y1, m1] = a.firstData.split('-').map(Number) as [number, number]
    const [y2, m2] = month.split('-').map(Number) as [number, number]
    return Math.min(36, Math.max(1, (y2 - y1) * 12 + (m2 - m1) + 1))
  })()
  const months = monthsBack(month, span)
  const flows = a.flowOf(months)
  const balances = a.balancesOf(months)
  const withData = flows.filter((f) => f.saved !== null)
  const sum = (k: 'income' | 'spending' | 'saved') => withData.reduce((s, f) => s + (f[k] ?? 0), 0)
  const best = withData.reduce<(typeof withData)[number] | null>((b, f) => (b === null || (f.saved ?? 0) > (b.saved ?? 0) ? f : b), null)
  const worst = withData.reduce<(typeof withData)[number] | null>((b, f) => (b === null || (f.saved ?? 0) < (b.saved ?? 0) ? f : b), null)
  const note = (m: YearMonth) => (m === monthOf(today) ? { note: 'até hoje' } : {})
  const cols = (k: 'income' | 'spending', tone: 'ok' | 'bad') => flows.map((f) => ({ key: f.month, label: mon(f.month), cents: f[k], tone, href: `/lancamentos?origem=conta&mes=${f.month}`, ...note(f.month) }))

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5">
      <aside aria-label="Resumo do período" className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6 lg:order-2">
        <Box id="an-ev-resumo" title={span === 1 ? '1 mês' : `${span} meses`} icon="trendingUp">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <p className="flex flex-col rounded-2xl bg-ok-bg px-3 py-2 text-ok"><span className="text-xs font-semibold">Entrou</span><Money cents={sum('income')} className="font-bold" /></p>
            <p className="flex flex-col rounded-2xl bg-bad-bg px-3 py-2 text-bad"><span className="text-xs font-semibold">Saiu</span><Money cents={sum('spending')} className="font-bold" /></p>
            <p className={`flex flex-col rounded-2xl px-3 py-2 ${sum('saved') < 0 ? 'bg-bad-bg text-bad' : 'bg-ok-bg text-ok'}`}><span className="text-xs font-semibold">{sum('saved') < 0 ? 'Faltou' : 'Sobrou'}</span><Money cents={sum('saved')} className="font-bold" /></p>
            <p className="flex flex-col rounded-2xl bg-card2 px-3 py-2"><span className="text-xs font-semibold text-muted">Média/mês</span><Money cents={withData.length ? Math.round(sum('saved') / withData.length) : 0} className="font-bold" /></p>
          </div>
          {best && worst && withData.length > 1 && (
            <p className="text-xs text-muted">Melhor mês: {monthLabel(best.month).toLowerCase()} (<Money cents={best.saved ?? 0} />). Pior: {monthLabel(worst.month).toLowerCase()} (<Money cents={worst.saved ?? 0} />).</p>
          )}
        </Box>
        <Box id="an-ev-mostrar" title="Mostrar" icon="sliders">
          <div role="radiogroup" aria-label="Período da evolução" className="grid grid-cols-2 gap-1 rounded-3xl bg-card2 p-1">
            {PERIODOS.filter((v) => v === 'inicio' || v === 'tudo' || Number(v) !== window + 1).map((v) => [v, v === 'inicio' ? `${monthsText(window + 1)} (Início)` : v === 'tudo' ? 'Tudo' : `${v} meses`] as const).map(([v, t]) => (
              <button key={v} type="button" role="radio" aria-checked={periodo === v} onClick={() => onPeriodo(v)}
                className={`min-h-11 rounded-full px-2 text-sm font-semibold ${periodo === v ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted'}`}>{t}</button>
            ))}
          </div>
          <p className="text-xs text-muted">Dinheiro que entrou e saiu da conta corrente e do dinheiro (pagamento de fatura entra; transferência entre suas contas, não). Não muda com Meu/Casa/Tudo.</p>
        </Box>
      </aside>

      <div className="flex min-w-0 flex-col gap-4 lg:order-1">
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <Box id="an-ev-entradas" title="Entradas por mês" icon="down">
            <ColumnChart labels height={170} caption="Entradas nas contas por mês" columns={cols('income', 'ok')} average={null} />
          </Box>
          <Box id="an-ev-saidas" title="Saídas por mês" icon="up">
            <ColumnChart labels height={170} caption="Saídas das contas por mês" columns={cols('spending', 'bad')} average={null} />
          </Box>
        </div>
        <Box id="an-ev-sobra" title="Sobra por mês" icon="coins" note="Verde = sobrou · vermelho = faltou">
          <ColumnChart labels height={190} caption="Sobra (entradas menos saídas) por mês"
            columns={flows.map((f) => ({ key: f.month, label: mon(f.month), cents: f.saved, tone: (f.saved ?? 0) < 0 ? 'bad' as const : 'ok' as const, ...note(f.month) }))} average={null} />
        </Box>
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <Box id="an-ev-saldo" title="Saldo da conta no fim de cada mês" icon="bank" note={a.isCurrent ? 'este mês: hoje' : undefined}>
            <ColumnChart labels height={170} caption="Saldo da conta corrente e do dinheiro no fim de cada mês (em branco antes da primeira importação)"
              columns={balances.map((b) => ({ key: b.month, label: mon(b.month), cents: b.cents, tone: 'brand' as const, ...note(b.month) }))} average={null} />
          </Box>
          <Box id="an-ev-pct" title="% guardado do que entrou" icon="percent">
            <ul className="divide-y divide-line text-sm">
              {[...flows].reverse().filter((f) => f.saved !== null).slice(0, span > 6 ? 12 : 6).map((f) => (
                <li key={f.month} className="flex min-h-10 items-center justify-between gap-2">
                  <span>{monthLabel(f.month)}</span>
                  <span className="flex items-center gap-2">
                    <Money cents={f.saved ?? 0} className={`font-semibold ${(f.saved ?? 0) < 0 ? 'text-bad' : ''}`} />
                    <span className={`num w-14 rounded-full px-2 py-0.5 text-center text-xs font-bold ${f.savedPct === null ? 'bg-card2 text-muted' : f.savedPct < 0 ? 'bg-bad-bg text-bad' : 'bg-ok-bg text-ok'}`}>
                      {f.savedPct === null ? '—' : `${String(f.savedPct).replace('.', ',')}%`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Box>
        </div>
      </div>
    </div>
  )
}
