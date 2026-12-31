import { Link, useSearchParams } from 'react-router'
import { Acerto } from '../components/casa/Acerto'
import { LancamentosCasa, NO_FILTERS, type CasaFilters } from '../components/casa/LancamentosCasa'
import { Resumo } from '../components/casa/Resumo'
import { useCasa } from '../components/casa/useCasa'
import { AReceber } from '../components/casa/AReceber'
import { useAReceber } from '../components/casa/useAReceber'
import { useViewer } from '../data/viewer'
import { Icon } from '../components/icons'
import { PageTop } from '../components/layout/PageTop'
import { SectionTabs, pickTab, type TabItem } from '../components/layout/SectionTabs'
import { MonthPicker } from '../components/MonthPicker'
import { Button, Notice } from '../components/ui'
import { formatCents } from '../lib/money'
import { monthLabel, monthOf, type YearMonth } from '../lib/months'
import { todayInSaoPaulo } from '../lib/dates'

type Tab = 'resumo' | 'lancamentos' | 'acerto' | 'receber'

/** Casa: Resumo, Lançamentos da casa, Acerto 50/50 (os dois veem tudo; só `household_expenses`) e A receber (só de quem está logado). */
export function Casa() {
  const [params, setParams] = useSearchParams()
  const today = todayInSaoPaulo()
  const month: YearMonth = params.get('mes') ?? monthOf(today)
  const d = useCasa(month)
  const { meId } = useViewer()
  const ar = useAReceber(meId, month)
  const set = (p: Record<string, string | null>) => {
    const n = new URLSearchParams(params)
    for (const [k, v] of Object.entries(p)) { if (v === null) n.delete(k); else n.set(k, v) }
    setParams(n, { replace: true })
  }
  const disputedHere = d.disputed.filter((e) => monthOf(e.date) === month).length
  const tabs: readonly TabItem<Tab>[] = [
    { id: 'resumo', label: 'Resumo' },
    { id: 'lancamentos', label: 'Lançamentos da casa', badge: disputedHere },
    { id: 'acerto', label: 'Acerto 50/50' },
    { id: 'receber', label: 'A receber' },
  ]
  const tab = pickTab(tabs, params.get('aba'), 'resumo')
  const filters: CasaFilters = {
    q: params.get('q') ?? '', who: params.get('quem') ?? '', cat: params.get('categoria') ?? '',
    show: params.get('ver') === 'contestados' ? 'contestados' : params.get('ver') === 'comentario' ? 'comentario' : 'todos',
  }
  const setFilters = (f: CasaFilters) => set({
    q: f.q || null, quem: f.who || null, categoria: f.cat || null, ver: f.show === NO_FILTERS.show ? null : f.show,
  })
  const monthName = (monthLabel(month).split(' ')[0] ?? '').toLowerCase()

  const subtitle = tab === 'receber' ? (ar.loading ? undefined : `${formatCents(ar.totalOpen)} a receber${ar.owing.length ? ` de ${ar.owing.length} ${ar.owing.length === 1 ? 'pessoa' : 'pessoas'}` : ''}`)
    : d.loading ? undefined
    : tab === 'acerto' ? `Saldo pendente: ${d.owesText(d.pending.total)}`
      : tab === 'lancamentos' ? `${d.inMonth.length} ${d.inMonth.length === 1 ? 'lançamento' : 'lançamentos'}${disputedHere ? ` · ${disputedHere} contestado${disputedHere > 1 ? 's' : ''}` : ''}`
        : `${formatCents(d.stats.total)} em ${monthName} · ${d.owesText(d.summary.owed)}`

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageTop title="Casa" subtitle={subtitle} controls={<>
        <div className="rounded-full bg-card shadow-sm md:bg-card2 md:shadow-none">
          <MonthPicker value={month} onChange={(m) => set({ mes: m === monthOf(today) ? null : m, gasto: null })} />
        </div>
        <Link to="/novo?casa=1" className="inline-flex min-h-11 items-center gap-1 rounded-full bg-card px-4 font-semibold shadow-sm hover:brightness-95 md:bg-card2 md:shadow-none">
          <Icon name="plus" size={18} /> Lançar gasto da casa
        </Link>
      </>} />
      <SectionTabs label="Seções da Casa" tabs={tabs} value={tab} onChange={(t) => set({ aba: t === 'resumo' ? null : t, gasto: null, pix: null, pessoa: null })} />

      {tab === 'receber' ? (
        meId && <AReceber meId={meId} d={ar} month={month} selected={params.get('pessoa')} onSelect={(id) => set({ pessoa: id })} />
      ) : d.error ? (
        <Notice tone="warn"><p>Não foi possível carregar os gastos da casa.</p><Button variant="secondary" className="mt-2" onClick={d.refetch}>Tentar de novo</Button></Notice>
      ) : d.loading ? (
        <p className="text-sm text-muted">Carregando…</p>
      ) : d.people.length < 2 || !d.meId ? (
        <Notice tone="info">A casa ainda não tem os dois membros.</Notice>
      ) : (
        <>
          {tab === 'resumo' && <Resumo d={d} month={month} go={set} />}
          {tab === 'lancamentos' && (
            <LancamentosCasa d={d} selected={params.get('gasto')} onSelect={(id) => set({ gasto: id })} filters={filters} setFilters={setFilters} />
          )}
          {tab === 'acerto' && <Acerto d={d} pixOpen={params.get('pix') === '1'} />}
        </>
      )}

      <p className="flex items-start gap-2 rounded-3xl bg-card px-4 py-3 text-sm text-muted shadow-[var(--shadow-soft)]">
        <Icon name="eye" size={16} className="mt-0.5 shrink-0" />
        {tab === 'receber' ? (
          <span>
            <strong className="text-ink">Quem vê o quê: </strong>
            O “A receber” é só seu: nem o outro membro da casa vê as pessoas, os gastos marcados ou os recebimentos.
          </span>
        ) : <span>
          <strong className="text-ink">Quem vê o quê: </strong>
          Aqui aparecem só data, descrição, valor, categoria, parcela e quem pagou. Os dois veem tudo desta tela; contas, cartões e saldos continuam só seus.
        </span>}
      </p>
    </div>
  )
}
