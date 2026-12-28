import { useSearchParams } from 'react-router'
import { useViewer } from '../data/viewer'
import { ScopeSwitch, type PlanScope } from '../components/plan/common'
import { Orcamento } from '../components/plan/Orcamento'
import { ContasPagar } from '../components/plan/ContasPagar'
import { Parcelas } from '../components/plan/Parcelas'
import { Metas } from '../components/plan/Metas'
import { Entradas } from '../components/plan/Entradas'

const TABS = [
  ['orcamento', 'Orçamento'],
  ['entradas', 'Entradas'],
  ['contas', 'Contas a pagar'],
  ['parcelas', 'Parcelas e faturas'],
  ['metas', 'Metas'],
] as const
type Tab = (typeof TABS)[number][0]

export function Planejar() {
  const { meId, people } = useViewer()
  const [params, setParams] = useSearchParams()
  const tab: Tab = (TABS.find(([t]) => t === params.get('aba'))?.[0]) ?? 'orcamento'
  const scope: PlanScope = params.get('de') === 'casa' ? 'household' : 'personal'
  const otherName = people.find((p) => p.id !== meId)?.name ?? 'O outro membro'
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(params)
    n.set(k, v)
    setParams(n, { replace: true })
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <h1 className="text-3xl font-extrabold tracking-tight">Planejar</h1>
      <nav aria-label="Seções do planejamento" className="flex flex-wrap gap-2">
        {TABS.map(([t, label]) => (
          <button key={t} type="button" aria-current={tab === t ? 'page' : undefined} onClick={() => set('aba', t)}
            className={`min-h-11 rounded-full border px-4 text-sm ${tab === t ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card'}`}>
            {label}
          </button>
        ))}
      </nav>
      {tab !== 'parcelas' && tab !== 'entradas' && <ScopeSwitch value={scope} onChange={(v) => set('de', v === 'household' ? 'casa' : 'meu')} otherName={otherName} />}
      {tab === 'orcamento' && <Orcamento key={scope} scope={scope} />}
      {tab === 'entradas' && <Entradas />}
      {tab === 'contas' && <ContasPagar key={scope} scope={scope} />}
      {tab === 'parcelas' && <Parcelas />}
      {tab === 'metas' && <Metas key={scope} scope={scope} />}
    </div>
  )
}
