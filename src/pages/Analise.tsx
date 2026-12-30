import { useSearchParams } from 'react-router'
import { Analise as Graficos } from '../components/home/Analise'
import { MediaTopo } from '../components/home/Topo'
import { MonthPicker } from '../components/MonthPicker'
import { Esqueleto } from '../components/ui'
import { useHouseholdExpenses } from '../data/finance'
import { useViewer } from '../data/viewer'
import { homeMonth } from '../domain/homeView'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { monthLabel, monthOf } from '../lib/months'
import { useHomeMoney } from '../data/homeMoney'
import { SaldoContas } from '../components/home/Painel'
import { SaldoPrevisto } from '../components/home/SaldoPrevisto'
import { cutoffDate } from '../domain/average'

const all = () => true

/** Tela Análise: saldo com detalhes e os quatro gráficos completos (Meu/Casa, mês e média). No computador, 2 × 2. */
export function Analise() {
  const { meId } = useViewer()
  const household = useHouseholdExpenses()
  const today = todayInSaoPaulo()
  const [params, setParams] = useSearchParams()
  const sel = homeMonth(params.get('mes'), today)
  const { money, loading } = useHomeMoney(sel.ref)
  const chooseMonth = (m: string) => setParams(m >= monthOf(today) ? {} : { mes: m }, { replace: true })
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <h1 className="text-3xl font-extrabold tracking-tight">Análise</h1>
      <div className="-mt-2 flex flex-wrap items-center gap-2" role="toolbar" aria-label="Mês e média da Análise">
        <div className="rounded-full bg-card shadow-[var(--shadow-soft)]">
          <MonthPicker value={sel.month} onChange={chooseMonth} />
        </div>
        <MediaTopo />
        {!sel.isCurrent && (
          <button type="button" onClick={() => chooseMonth(monthOf(today))}
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-brand underline-offset-2 hover:underline">
            Voltar para hoje
          </button>
        )}
      </div>
      {/* Saldo completo: média do dia, gráfico de 90 dias, cada conta e a conta do previsto */}
      {meId && (loading ? <Esqueleto linhas={1} /> : (
        <div className={`grid gap-3 ${money.hasAccounts && sel.isCurrent ? 'grid-cols-2' : ''}`}>
          <SaldoContas meId={meId} at={sel.ref} isCurrent={sel.isCurrent} bank={money.bank} available={money.available} billsDue={money.billsDue} saved={money.saved} />
          {money.hasAccounts && sel.isCurrent && (
            <SaldoPrevisto balance={money.bank} expectedIncome={money.projection.expectedIncome} bills={money.billsDue}
              invoices={money.invoicesDue} projected={money.projection.projected} monthName={monthLabel(sel.month)}
              endDay={formatDateBR(cutoffDate(sel.month, 31)).slice(0, 5)} vs={money.projectedVs} isCurrent usesPlans={money.usesPlans} />
          )}
        </div>
      ))}
      {meId ? <Graficos meId={meId} today={today} month={sel.month} householdLoading={household.isPending} isVisible={all} variant="pagina" />
        : <Esqueleto linhas={2} />}
    </div>
  )
}
