import { useSearchParams } from 'react-router'
import { Comparar, type LadoA } from '../components/analise/Comparar'
import { Evolucao, PERIODOS, type Periodo } from '../components/analise/Evolucao'
import { PorCategoria } from '../components/analise/PorCategoria'
import { VisaoGeral } from '../components/analise/VisaoGeral'
import { useAnalise } from '../components/analise/useAnalise'
import { MediaTopo } from '../components/home/Topo'
import { PageTop } from '../components/layout/PageTop'
import { SectionTabs, pickTab, type TabItem } from '../components/layout/SectionTabs'
import { MonthPicker } from '../components/MonthPicker'
import { Esqueleto } from '../components/ui'
import { COST_VIEWS } from '../domain/costView'
import { homeMonth } from '../domain/homeView'
import { useViewer } from '../data/viewer'
import { todayInSaoPaulo } from '../lib/dates'
import { monthLabel, monthOf } from '../lib/months'
import { usePrefs } from '../lib/PrefsContext'

type Aba = 'geral' | 'categorias' | 'evolucao' | 'comparar'
const TABS: readonly TabItem<Aba>[] = [
  { id: 'geral', label: 'Visão geral' }, { id: 'categorias', label: 'Por categoria' },
  { id: 'evolucao', label: 'Evolução' }, { id: 'comparar', label: 'Comparar meses' },
]
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)
const ym = (v: string | null) => (v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null)

/** Tela Análise: Meu/Casa/Tudo, mês e média no topo; quatro abas (`?aba=`). */
export function Analise() {
  const { meId } = useViewer()
  const { prefs, setPrefs } = usePrefs()
  const today = todayInSaoPaulo()
  const [params, setParams] = useSearchParams()
  const sel = homeMonth(params.get('mes'), today)
  const tab = pickTab(TABS, params.get('aba'), 'geral')
  const view = prefs.averageView
  const window = prefs.averageWindow
  const a = useAnalise(meId ?? '', view, sel.month, today, window)

  const set = (changes: Record<string, string | null>) => {
    const n = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) { if (v === null) n.delete(k); else n.set(k, v) }
    setParams(n, { replace: true })
  }
  const chooseMonth = (m: string) => set({ mes: m >= monthOf(today) ? null : m, cat: null, b: null })
  const periodo: Periodo = PERIODOS.find((v) => v === params.get('periodo')) ?? 'inicio'
  const aParam = params.get('a')
  const sideA: LadoA | null = aParam === 'media' ? 'media' : ym(aParam)

  const subtitle = tab === 'evolucao' ? 'Dinheiro das suas contas, mês a mês'
    : tab === 'comparar' ? 'Escolha dois meses para comparar'
      : tab === 'categorias' ? `${monthLabel(sel.month)} · toque numa categoria para ver os detalhes`
        : `${monthLabel(sel.month)}${sel.isCurrent ? ' até hoje' : ''} · média dos últimos ${window} ${window === 1 ? 'mês' : 'meses'}`

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageTop title="Análise" subtitle={subtitle} controls={
        <div role="toolbar" aria-label="Visão, média e mês da Análise" className="flex min-w-0 flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Visão" className="grid min-w-0 flex-1 grid-cols-3 rounded-full bg-card p-1 shadow-[var(--shadow-soft)] md:flex-none md:bg-card2 md:shadow-none">
            {COST_VIEWS.map((v) => (
              <button key={v.id} type="button" role="radio" aria-checked={view === v.id} title={v.explain} onClick={() => setPrefs({ averageView: v.id })}
                className={`min-h-11 rounded-full px-4 text-sm font-semibold ${view === v.id ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{v.label}</button>
            ))}
          </div>
          <MediaTopo />
          <div className="rounded-full bg-card shadow-[var(--shadow-soft)] md:bg-card2 md:shadow-none">
            <MonthPicker value={sel.month} onChange={chooseMonth} />
          </div>
          {!sel.isCurrent && (
            <button type="button" onClick={() => chooseMonth(monthOf(today))}
              className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-brand underline-offset-2 hover:underline">
              Voltar para hoje
            </button>
          )}
        </div>
      } />
      <p className="-mt-1 text-xs text-muted">Visão {COST_VIEWS.find((v) => v.id === view)?.label}: {lower(COST_VIEWS.find((v) => v.id === view)?.explain ?? '')}</p>
      <SectionTabs label="Seções da análise" tabs={TABS} value={tab} onChange={(t) => set({ aba: t === 'geral' ? null : t, cat: null })} />

      {!meId || a.loading ? <Esqueleto linhas={4} /> : (
        tab === 'geral' ? <VisaoGeral a={a} view={view} month={sel.month} today={today} window={window} />
          : tab === 'categorias' ? <PorCategoria a={a} view={view} month={sel.month} today={today} window={window} selected={params.get('cat')} onSelect={(id) => set({ cat: id })} />
            : tab === 'evolucao' ? <Evolucao a={a} month={sel.month} today={today} periodo={periodo} window={window} onPeriodo={(p) => set({ periodo: p === 'inicio' ? null : p })} />
              : <Comparar a={a} month={sel.month} today={today} window={window} sideA={sideA} sideB={ym(params.get('b'))} onChange={(n) => set({ a: n.a, b: n.b })} />
      )}
    </div>
  )
}
