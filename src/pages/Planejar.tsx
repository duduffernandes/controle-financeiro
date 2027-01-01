import { useState } from 'react'
import { QuemVe } from '../components/ui'
import { useSearchParams } from 'react-router'
import { useViewer } from '../data/viewer'
import { PageTop } from '../components/layout/PageTop'
import { SectionTabs, pickTab, type TabItem } from '../components/layout/SectionTabs'
import { MonthPicker } from '../components/MonthPicker'
import type { PlanScope } from '../components/plan/common'
import { Orcamento } from '../components/plan/Orcamento'
import { ContasPagar, useContasBadge } from '../components/plan/ContasPagar'
import { Parcelas } from '../components/plan/Parcelas'
import { Metas } from '../components/plan/Metas'
import { Entradas } from '../components/plan/Entradas'
import { EconomizarAba } from '../components/plan/EconomizarAba'
import { useSavings } from '../components/save/useSavings'
import { todayInSaoPaulo } from '../lib/dates'
import { monthOf, type YearMonth } from '../lib/months'

type Tab = 'economizar' | 'orcamento' | 'entradas' | 'contas' | 'parcelas' | 'metas'
/** Entradas e Parcelas são sempre pessoais (contas e cartões de cada um). */
const PERSONAL_ONLY: readonly Tab[] = ['entradas', 'parcelas']
/** Abas em que o mês escolhido muda o que aparece */
const WITH_MONTH: readonly Tab[] = ['orcamento', 'entradas']

export function Planejar() {
  const { meId, people } = useViewer()
  const [params, setParams] = useSearchParams()
  const today = todayInSaoPaulo()
  const [summary, setSummary] = useState('')
  const scope: PlanScope = params.get('de') === 'casa' ? 'household' : 'personal'
  const month: YearMonth = params.get('mes') ?? monthOf(today)
  const savings = useSavings(scope)
  const late = useContasBadge(scope)

  const tabs: readonly TabItem<Tab>[] = [
    { id: 'economizar', label: 'Economizar', badge: savings.top.length },
    { id: 'orcamento', label: 'Orçamento' },
    { id: 'entradas', label: 'Entradas' },
    { id: 'contas', label: 'Contas a pagar', badge: late },
    { id: 'parcelas', label: 'Parcelas e faturas' },
    { id: 'metas', label: 'Metas' },
  ]
  const tab = pickTab(tabs, params.get('aba'), 'economizar')
  const set = (p: Record<string, string | null>) => {
    const n = new URLSearchParams(params)
    for (const [k, v] of Object.entries(p)) { if (v === null) n.delete(k); else n.set(k, v) }
    setParams(n, { replace: true })
  }
  const otherName = people.find((p) => p.id !== meId)?.name ?? 'O outro membro'
  const personalOnly = PERSONAL_ONLY.includes(tab)
  const view: PlanScope = personalOnly ? 'personal' : scope
  const onSummary = (s: string) => setSummary((old) => (old === s ? old : s))

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageTop title="Planejamento" subtitle={summary || undefined} controls={<>
        {!personalOnly && (
          <div role="radiogroup" aria-label="Meu ou Casa" className="grid min-w-0 flex-1 grid-cols-2 rounded-full bg-card p-1 shadow-[var(--shadow-soft)] md:w-56 md:flex-none md:bg-card2 md:shadow-none">
            {([['personal', 'Meu'], ['household', 'Casa']] as const).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={scope === v} onClick={() => set({ de: v === 'household' ? 'casa' : null })}
                className={`min-h-11 rounded-full px-4 text-sm font-semibold ${scope === v ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted'}`}>{label}</button>
            ))}
          </div>
        )}
        {WITH_MONTH.includes(tab) && (
          <MonthPicker value={month} onChange={(m) => set({ mes: m === monthOf(today) ? null : m })} />
        )}
      </>} />
      <SectionTabs label="Seções do planejamento" tabs={tabs} value={tab} onChange={(t) => set({ aba: t === 'economizar' ? null : t, cartao: null })} />

      {tab === 'economizar' && <EconomizarAba key={view} view={view} onSummary={onSummary} />}
      {tab === 'orcamento' && <Orcamento key={view} scope={view} month={month} onSummary={onSummary} />}
      {tab === 'entradas' && <Entradas month={month} onSummary={onSummary} />}
      {tab === 'contas' && <ContasPagar key={view} scope={view} onSummary={onSummary} />}
      {tab === 'parcelas' && <Parcelas onSummary={onSummary} />}
      {tab === 'metas' && <Metas key={view} scope={view} onSummary={onSummary} />}

      <QuemVe resumo={personalOnly || view === 'personal' ? `só você vê · ${otherName} não vê` : 'os dois veem e editam'}>
          {personalOnly ? `${tab === 'entradas' ? 'Entradas' : 'Cartões e parcelas'} são só seus (e de quem você liberou em Ajustes). ${otherName} não vê.`
            : view === 'personal' ? `Só você vê (e quem você liberou em Ajustes). ${otherName} não vê.`
              : `O que está em Casa é visível e editável pelos dois. Seus bancos, cartões e saldos continuam só seus.`}
      </QuemVe>
    </div>
  )
}
