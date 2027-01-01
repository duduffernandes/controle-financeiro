import { useMemo } from 'react'
import { Link } from 'react-router'
import type { useHomeMoney } from '../../data/homeMoney'
import { cutoffDate } from '../../domain/average'
import { monthSeries } from '../../domain/dashboard'
import { formatDateBR } from '../../lib/dates'
import { monthLabel, monthOf } from '../../lib/months'
import { usePrefs } from '../../lib/PrefsContext'
import type { Slide } from '../Carrossel'
import { Delta } from '../charts'
import { Money } from '../Money'
import { Esqueleto, Notice } from '../ui'
import { Bloco, Caixa, LinhaInicio, Valor } from './Caixa'
import { FluxoMes, SaldoContas, costUpTo, useCostEntries, useSaldoContas } from './Painel'
import { SaldoPrevisto } from './SaldoPrevisto'

type HomeMoney = ReturnType<typeof useHomeMoney>['money']

/** Linha "Detalhes das contas": Saldo na conta, Fluxo do mês e Saldo previsto (este só no mês atual). */
export function LinhaContas({ meId, at, isCurrent, money, loading }: { meId: string; at: string; isCurrent: boolean; money: HomeMoney; loading: boolean }) {
  const { prefs } = usePrefs()
  const saldo = useSaldoContas(meId, at)
  const house = useCostEntries(meId, 'house')
  const houseVs = useMemo(() => monthSeries(costUpTo(house.entries, meId), at, house.dataMonths, prefs.averageWindow, prefs.averageWindow),
    [house.entries, house.dataMonths, meId, at, prefs.averageWindow])
  const month = monthOf(at)
  const mes = monthLabel(month).toLowerCase().replace(/ de \d{4}$/, '')
  const endDay = formatDateBR(cutoffDate(month, 31)).slice(0, 5)
  const link = { to: isCurrent ? '/analise?aba=evolucao' : `/analise?aba=evolucao&mes=${month}`, text: 'Ver evolução em Análise' }

  if (loading || saldo.loading) return <LinhaInicio id="linha-contas" title="Detalhes das contas" slides={[{ key: 'x', name: 'Carregando', node: <Esqueleto linhas={1} /> }]} />
  if (!saldo.data.hasAny) {
    return (
      <LinhaInicio id="linha-contas" title="Detalhes das contas" slides={[{ key: 'x', name: 'Contas', node: (
        <Notice>Cadastre suas contas para ver saldo e disponível. <Link to="/contas" className="underline">Cadastrar</Link></Notice>
      ) }]} />
    )
  }
  const d = saldo.data
  const used = money.bank < 0 ? Math.min(-money.bank, d.overdraft) : 0
  const result = money.flow.income - money.flow.spending

  const slides: Slide[] = [
    { key: 'saldo', name: 'Saldo', node: (
      <Caixa id="cx-saldo" icon="wallet" title={d.accounts > 1 ? 'Saldo nas contas' : 'Saldo na conta'} badge={<Delta vs={d.vs} goodWhen="up" compact />}
        details={<SaldoContas meId={meId} at={at} isCurrent={isCurrent} bank={money.bank} available={money.available} billsDue={money.billsDue} saved={money.saved} alwaysOpen />}>
        <div>
          <Valor cents={money.bank} tone={money.bank < 0 ? 'bad' : undefined} />
          <p className="mt-2 text-sm text-muted">{isCurrent ? 'Conta corrente' : `No fim de ${mes}`}</p>
        </div>
        {isCurrent && (
          <div className="grid grid-cols-2 gap-2">
            <Bloco label="Livre após faturas" icon="check" cents={money.available} tone={money.available < 0 ? 'bad' : 'ok'} />
            {d.overdraft > 0 && money.bank < 0
              ? <Bloco label="Limite usado" text={<><Money cents={used} /> de <Money cents={d.overdraft} /></>} tone="warn" />
              : <Bloco label={`Previsto p/ ${endDay}`} cents={money.projection.projected} tone={money.projection.projected < 0 ? 'bad' : 'plain'} />}
          </div>
        )}
        {isCurrent && d.overdraft > 0 && money.bank < 0 && (
          <div>
            <div aria-hidden="true" className="h-2 rounded-full bg-card2"><span className="block h-full rounded-full bg-warn" style={{ width: `${(used / d.overdraft) * 100}%` }} /></div>
            <p className="mt-1 text-xs text-muted"><Money cents={d.overdraft - used} /> de limite ainda disponível</p>
          </div>
        )}
      </Caixa>
    ) },
    { key: 'fluxo', name: 'Fluxo', node: (
      <Caixa id="cx-fluxo" icon="chart" title={`Fluxo de ${mes}`}
        badge={isCurrent ? <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${money.flowProjected < 0 ? 'bg-bad-bg text-bad' : 'bg-ok-bg text-ok'}`}>{money.flowProjected < 0 ? 'Falta' : 'Sobra'} <Money cents={Math.abs(money.flowProjected)} /></span> : undefined}
        details={<FluxoMes meId={meId} at={at} isCurrent={isCurrent} flow={money.flow} incomeVs={money.incomeVs} spendingVs={money.spendingVs} flowProjected={money.flowProjected} flowVs={money.flowVs} />}
        detailsTitle={`Fluxo de ${mes}`}>
        <div>
          <p className={`leading-none ${result < 0 ? 'text-bad' : ''}`}><span aria-hidden="true" className="text-xl font-extrabold">{result < 0 ? '−' : '+'}</span><Money cents={Math.abs(result)} size="tile" /></p>
          <p className="mt-2 text-sm text-muted">{result < 0 ? 'Saiu mais do que entrou' : 'Entrou mais do que saiu'}{isCurrent ? ` até o dia ${Number(at.slice(8, 10))}` : ''}</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Bloco label="Entradas" icon="up" cents={money.flow.income} tone="ok" to={`/lancamentos?origem=conta&mes=${month}`} />
          <Bloco label="Saídas" icon="down" cents={money.flow.spending} tone="bad" to={`/lancamentos?origem=conta&mes=${month}`} />
          {!house.loading && <Bloco label="Gastos da Casa" icon="house" cents={houseVs.vs.current} to={`/casa?mes=${month}`} />}
        </div>
      </Caixa>
    ) },
  ]
  if (isCurrent && money.hasAccounts) slides.push({ key: 'previsto', name: 'Previsto', node: (
    <Caixa id="cx-previsto" icon="calendar" title="Saldo previsto" badge={<Delta vs={money.projectedVs} goodWhen="up" compact />}
      details={<SaldoPrevisto balance={money.bank} expectedIncome={money.projection.expectedIncome} bills={money.billsDue} invoices={money.invoicesDue}
        projected={money.projection.projected} monthName={monthLabel(month)} endDay={endDay} vs={money.projectedVs} isCurrent usesPlans={money.usesPlans} repeating={money.repeatingUsed} alwaysOpen />}>
      <div>
        <Valor cents={money.projection.projected} tone={money.projection.projected < 0 ? 'bad' : undefined} />
        <p className="mt-2 text-sm text-muted">No fim do mês ({endDay})</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Bloco label="+ A receber" cents={money.projection.expectedIncome} tone="ok" />
        <Bloco label="− A pagar" cents={money.billsDue + money.invoicesDue} tone="bad" />
      </div>
      {!money.usesPlans && (
        <Link to="/planejar?aba=entradas" className="text-sm font-semibold text-brand underline-offset-2 hover:underline">
          {money.repeatingUsed > 0 ? `Conta com ${money.repeatingUsed} ${money.repeatingUsed === 1 ? 'entrada que se repete' : 'entradas que se repetem'} · Cadastrar ›` : 'Cadastrar entradas previstas ›'}
        </Link>
      )}
    </Caixa>
  ) })
  return <LinhaInicio id="linha-contas" title="Detalhes das contas" link={link} slides={slides} />
}
