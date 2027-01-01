import type { ReactNode } from 'react'
import { Fit } from '../Fit'
import { Link } from 'react-router'
import { useHomePrefs } from '../../data/homePrefs'
import { useWeather } from '../../data/weather'
import type { useHomeMoney } from '../../data/homeMoney'
import { greetingInSaoPaulo, longDateBR } from '../../lib/dates'
import { monthVsText } from '../../domain/monthVs'
import { monthOf, shiftMonth, monthLabel, shortMonth } from '../../lib/months'
import { usePrefs } from '../../lib/PrefsContext'
import { useAnalise } from '../analise/useAnalise'
import { Icon } from '../icons'
import { Money } from '../Money'
import { Personalizar } from './Personalizar'
import { MediaTopo } from './Topo'

type HomeMoney = ReturnType<typeof useHomeMoney>['money']
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/**
 * Topo do Início (desenho aprovado, opção "Céu claro"): saudação, data, clima com a condição do tempo,
 * controles juntos e com nome ("Mês", "Comparar com", Personalizar) e a faixa com os 4 números do dia.
 */
export function TopoInicio({ name, meId, today, month, onMonth, money, loading }: {
  name: string; meId: string; today: string; month: string; onMonth: (m: string) => void; money: HomeMoney; loading: boolean
}) {
  const { weatherCity } = useHomePrefs()
  const weather = useWeather(weatherCity)
  const w = weather.data
  const isCurrent = month === monthOf(today)
  const date = cap(longDateBR(today).replace(/ de \d{4}$/, ''))
  return (
    <header className="relative min-w-0 overflow-hidden rounded-3xl bg-[linear-gradient(115deg,var(--color-card)_0%,var(--color-card2)_60%,var(--color-sky)_100%)] px-4 py-4 shadow-[var(--shadow-soft)] md:px-6 md:py-5">
      <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 size-56 rounded-full bg-[radial-gradient(circle,rgb(255_236_170/0.55)_0%,transparent_70%)] dark:opacity-30" />
      <div className="relative flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight">{greetingInSaoPaulo()}, {name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
            <span>{date}</span>
            {w && (
              <span className="inline-flex items-center gap-2 rounded-full bg-card py-1 pl-1 pr-3 text-sm text-ink shadow-[var(--shadow-soft)]">
                <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-warn-bg text-base">{w.icon}</span>
                <span className="num font-bold">{w.temp}°</span>
                <span className="text-muted">{w.label} · {w.city}</span>
              </span>
            )}
          </p>
        </div>
        <div role="toolbar" aria-label="Mês e média do Início" className="flex flex-wrap items-center gap-2">
          {/* Celular: Mês, Comparar com e Personalizar numa linha só (textos curtos; o nome completo fica para o leitor de tela) */}
          <div className="flex w-full min-w-0 items-center justify-between rounded-full bg-card p-1 shadow-[var(--shadow-soft)] sm:w-auto sm:justify-start">
            <div className="flex min-w-0 items-center sm:gap-1 sm:px-2">
              <button type="button" onClick={() => onMonth(shiftMonth(month, -1))} aria-label="Mês anterior" className="grid size-11 place-items-center rounded-full text-muted hover:bg-card2">
                <Icon name="chevronLeft" size={18} />
              </button>
              <span className="flex flex-col leading-tight">
                <span className="text-xs font-semibold text-muted">Mês</span>
                <span className="text-sm font-bold sm:min-w-32" aria-live="polite">
                  <span aria-hidden="true" className="sm:hidden">{shortMonth(month)}</span>
                  <span className="max-sm:sr-only">{monthLabel(month)}</span>
                </span>
              </span>
              <button type="button" onClick={() => onMonth(shiftMonth(month, 1))} aria-label="Próximo mês" disabled={isCurrent}
                className="grid size-11 place-items-center rounded-full text-muted hover:bg-card2 disabled:opacity-40">
                <Icon name="chevronRight" size={18} />
              </button>
            </div>
            <span aria-hidden="true" className="h-8 w-px shrink-0 bg-line" />
            <MediaTopo />
            <span aria-hidden="true" className="h-8 w-px shrink-0 bg-line" />
            <Personalizar />
          </div>
          {!isCurrent && (
            <button type="button" onClick={() => onMonth(monthOf(today))}
              className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-brand underline-offset-2 hover:underline">
              Voltar para hoje
            </button>
          )}
        </div>
      </div>
      {meId && !loading && <Numeros meId={meId} today={today} month={month} isCurrent={isCurrent} money={money} />}
    </header>
  )
}

/** Um número do topo; tocar em qualquer lugar da caixa abre a tela com os detalhes (`to`). */
function Num({ label, short, children, tone, wide, to, goLabel }: { label: string; short?: string; children: ReactNode; tone?: 'ok' | 'warn' | 'bad' | undefined; wide?: boolean; to: string; goLabel: string }) {
  const color = tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : tone === 'bad' ? 'text-bad' : 'text-ink'
  return (
    <div className={`@container relative flex min-w-0 flex-col gap-1 rounded-2xl bg-card/90 px-3.5 py-2.5 hover:bg-card has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-brand ${wide ? 'col-span-2 sm:col-span-1' : ''}`}>
      <dt className="text-xs text-muted">{short ? <><span aria-hidden="true" className="sm:hidden">{short}</span><span className="max-sm:sr-only">{label}</span></> : label}</dt>
      <dd className={`num whitespace-nowrap text-[clamp(0.8rem,9cqi,1.05rem)] font-extrabold ${color}`}>
        <Link to={to} className="outline-none after:absolute after:inset-0 after:rounded-2xl">
          <Fit min={0.6}>{children}<span className="sr-only"> · {goLabel}</span></Fit>
        </Link>
      </dd>
    </div>
  )
}

/** Faixa do topo: saldo, faturas em aberto, livre após faturas e gastos do mês contra a média (% e R$). */
function Numeros({ meId, today, month, isCurrent, money }: { meId: string; today: string; month: string; isCurrent: boolean; money: HomeMoney }) {
  const { prefs } = usePrefs()
  const a = useAnalise(meId, prefs.averageView, month, today, prefs.averageWindow)
  const invoices = money.debts.reduce((s, d) => s + d.debt, 0)
  const c = a.loading ? null : a.c
  const vs = monthVsText({ current: c && c.status !== 'future' ? c.current : 0, average: c && c.status === 'ok' ? c.average : null }, isCurrent, today)
  return (
    <dl className="relative mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      <Num label={isCurrent ? 'Saldo nas contas' : 'Saldo no fim do mês'} to="/contas" goLabel="ver as contas"><Money cents={money.bank} /></Num>
      {isCurrent && <Num label="Faturas em aberto" tone={invoices > 0 ? 'warn' : undefined} to="/contas?aba=cartoes" goLabel="ver os cartões"><Money cents={invoices} /></Num>}
      {isCurrent && <Num label="Livre após faturas" tone={money.available < 0 ? 'bad' : 'ok'} to="/contas" goLabel="ver as contas"><Money cents={money.available} /></Num>}
      <Num label="Gastos do mês × média" short="Gastos × média" to="/analise" goLabel="ver a análise" tone={vs.kind === 'diff' ? (vs.pct > 0 ? 'bad' : 'ok') : undefined}>
        {vs.kind === 'empty' ? <span className="text-muted">Sem gastos ainda</span>
          : vs.kind === 'early' ? <span className="text-muted">Cedo para comparar</span>
          : vs.kind === 'none' ? <span className="text-muted">Sem média ainda</span>
            : vs.kind === 'within' ? <>Dentro da média</>
              : <>{vs.pct > 0 ? '+' : '−'}{Math.abs(vs.pct)}% <span className="block text-xs font-bold sm:inline"><span aria-hidden="true" className="max-sm:hidden">· </span><Money cents={Math.abs(vs.diff)} /> {vs.diff > 0 ? 'acima' : 'abaixo'}</span></>}
      </Num>
    </dl>
  )
}
