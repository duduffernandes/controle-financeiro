import { Fragment } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useHouseholdExpenses } from '../data/finance'
import { useHomeMoney } from '../data/homeMoney'
import { useHomePrefs } from '../data/homePrefs'
import { useHousehold } from '../data/household'
import { homeMonth } from '../domain/homeView'
import type { HomeBlockKey } from '../domain/homeSections'
import { whoSeesMyData } from '../lib/accessSummary'
import { todayInSaoPaulo } from '../lib/dates'
import { monthOf } from '../lib/months'
import { Icon } from '../components/icons'
import { Esqueleto, Notice } from '../components/ui'
import { Alertas } from '../components/home/Alertas'
import { Analise } from '../components/home/Analise'
import { LinhaContas } from '../components/home/LinhaContas'
import { LinhaFaturas } from '../components/home/LinhaFaturas'
import { LinhaPlanejamento } from '../components/home/LinhaPlanejamento'
import { LinhaSugestoes } from '../components/home/LinhaSugestoes'
import { TopoInicio } from '../components/home/TopoInicio'

export function Inicio() {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : ''
  const hasMfa = status.kind === 'ready' && status.hasMfa
  const { data, isPending, isError, refetch } = useHousehold()
  const household = useHouseholdExpenses()
  const today = todayInSaoPaulo()
  const { isVisible, order } = useHomePrefs()
  // Mês escolhido no topo: vale para todo o Início (mês passado usa o último dia dele)
  const [params, setParams] = useSearchParams()
  const sel = homeMonth(params.get('mes'), today)
  const chooseMonth = (m: string) => setParams(m >= monthOf(today) ? {} : { mes: m }, { replace: true })
  const { money, loading: loadingMoney } = useHomeMoney(sel.ref)

  if (isPending) return <Esqueleto linhas={3} />
  if (isError)
    return (
      <Notice tone="bad">
        Não foi possível carregar seus dados.{' '}
        <button className="underline" onClick={() => void refetch()}>Tentar de novo</button>
      </Notice>
    )
  if (!data)
    return (
      <Notice tone="warn">
        Seu login funciona, mas você ainda não faz parte de uma casa. Peça ao administrador para concluir a
        configuração.
      </Notice>
    )

  /** Cada linha do Início, na ordem que a pessoa escolheu em Personalizar. */
  const block = (key: HomeBlockKey, id: string) => {
    if (!isVisible(key)) return null
    switch (key) {
      case 'contas': return <LinhaContas meId={id} at={sel.ref} isCurrent={sel.isCurrent} money={money} loading={loadingMoney} />
      case 'faturas': return <LinhaFaturas meId={id} today={today} at={sel.ref} isCurrent={sel.isCurrent} />
      case 'analise': return <Analise meId={id} today={today} month={sel.month} householdLoading={household.isPending} isVisible={() => true} variant="painel" />
      case 'planejamento': return <LinhaPlanejamento meId={id} today={today} upcoming={loadingMoney ? [] : money.upcoming} isCurrent={sel.isCurrent} />
      case 'sugestoes': return <LinhaSugestoes />
    }
  }

  const me = data.people.find((p) => p.id === meId)
  const visibility = whoSeesMyData(meId, data.people, data.grants)

  return (
    <div className="flex flex-col gap-5">
      <TopoInicio name={me?.name ?? 'você'} today={today} month={sel.month} onMonth={chooseMonth} />

      {!hasMfa && (
        <Notice tone="warn">
          <strong>Recomendado:</strong> ative a verificação em duas etapas.{' '}
          {me?.role === 'admin' && 'Ela é obrigatória para você ver os dados pessoais dos outros membros. '}
          <Link to="/ajustes?aba=seguranca" className="underline">Ativar em Ajustes</Link>
        </Notice>
      )}

      <Alertas />

      {meId && order.map((key) => <Fragment key={key}>{block(key, meId)}</Fragment>)}

      <section aria-labelledby="privacidade" className="rounded-3xl bg-card px-4 py-3 shadow-[var(--shadow-soft)]">
        <h2 id="privacidade" className="mb-1 flex items-center gap-2 text-sm font-bold"><Icon name="eye" size={16} className="text-muted" />Quem vê o quê</h2>
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted">
          {visibility.map((line) => <li key={line}>{line}</li>)}
          <li>Tudo marcado como Casa é visível para os dois, sem banco, cartão ou saldo.</li>
        </ul>
      </section>
    </div>
  )
}

