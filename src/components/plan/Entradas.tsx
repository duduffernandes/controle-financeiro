import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { displayName } from '../../domain/cleanName'
import { useAccounts } from '../../data/finance'
import { useHomePrefs } from '../../data/homePrefs'
import { stoppedKey, useIncomeOutlook } from '../../data/incomeOutlook'
import { toIncomePlan, useArchiveIncomePlan, useIncomePlans, useSaveIncomePlan, type IncomePlanRow } from '../../data/incomePlans'
import { useViewer } from '../../data/viewer'
import { dayIn, receivedPlans, type IncomeSuggestion } from '../../domain/incomePlans'
import { todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { monthLabel, type YearMonth } from '../../lib/months'
import { TwoCol } from '../layout/TwoCol'
import { Badge, PaceBar, Panel, Tile, Tiles, panel } from './parts'
import { Money } from '../Money'
import { useToast } from '../Toast'
import { Button, Esqueleto, Field, Notice } from '../ui'
import { selectClass } from './common'

type Draft = { id?: string; /** Veio de uma sugestão: ao salvar, ela não volta */ suggestionKey?: string; description: string; amountCents: number | null; varies: boolean; day: number; accountId: string | null }

/** Planejar → Entradas: o que vai entrar na conta (salário, freelas...). Pessoal; usado no saldo previsto e no alerta. */
type IncomeState = 'received' | 'late' | 'expected'
const STATE: Record<IncomeState, { label: string; tone: 'ok' | 'bad' | 'muted' }> = {
  received: { label: 'Recebida', tone: 'ok' }, late: { label: 'Não caiu ainda', tone: 'bad' }, expected: { label: 'A receber', tone: 'muted' },
}

/** Planejar → Entradas: o que vai entrar na conta (salário, freelas...). Pessoal; usado no saldo previsto e no alerta. */
export function Entradas({ month, onSummary }: { month: YearMonth; onSummary: (s: string) => void }) {
  const { meId } = useViewer()
  const plans = useIncomePlans(meId)
  const accounts = useAccounts(meId)
  const prefs = useHomePrefs()
  const archive = useArchiveIncomePlan()
  const toast = useToast()
  const [editing, setEditing] = useState<Draft | null>(null)
  const today = todayInSaoPaulo()

  const rows = useMemo(() => plans.data ?? [], [plans.data])
  const outlook = useIncomeOutlook(meId)
  const { incomes, suggestions, stopped } = outlook
  const received = useMemo(() => receivedPlans(rows.map(toIncomePlan), incomes, month), [rows, incomes, month])
  const active = rows.filter((r) => !r.archived)
  const archived = rows.filter((r) => r.archived)
  const accName = new Map((accounts.data ?? []).map((a) => [a.id, a.nickname]))
  const stateOf = (r: IncomePlanRow): IncomeState => received.has(r.id) ? 'received' : dayIn(month, r.day) < today ? 'late' : 'expected'
  const sum = (f: (r: IncomePlanRow) => boolean) => active.filter(f).reduce((t, r) => t + r.amount_cents, 0)
  const planned = sum(() => true)
  const got = sum((r) => stateOf(r) === 'received')
  const late = sum((r) => stateOf(r) === 'late')
  const monthName = monthLabel(month).split(' ')[0]?.toLowerCase() ?? ''

  useEffect(() => {
    if (plans.isPending) return
    onSummary(active.length === 0 ? 'Nenhuma entrada cadastrada' : `${formatCents(got)} de ${formatCents(planned)} já entrou`)
  }, [plans.isPending, active.length, got, planned, onSummary])

  const fromSuggestion = (s: IncomeSuggestion): Draft =>
    ({ suggestionKey: s.key, description: s.description, amountCents: s.amountCents, varies: s.varies, day: s.day, accountId: null })
  const fromRow = (r: IncomePlanRow): Draft =>
    ({ id: r.id, description: r.description, amountCents: r.amount_cents, varies: r.varies, day: r.day, accountId: r.account_id })
  const newDraft = (): Draft => ({ description: '', amountCents: null, varies: false, day: Number(today.slice(8)), accountId: null })

  const main = (
    <>
      {editing && (
        <IncomeForm draft={editing} accounts={(accounts.data ?? []).filter((a) => !a.archived && (a.type === 'checking' || a.type === 'cash'))}
          onDone={() => setEditing(null)} onSaved={() => { if (editing.suggestionKey) prefs.dismiss(editing.suggestionKey) }} />
      )}
      {plans.isPending ? <Esqueleto linhas={3} texto="Carregando entradas…" />
        : plans.isError ? <Notice tone="bad">Não foi possível carregar as entradas.</Notice>
          : active.length === 0 ? <Notice tone="info">Nenhuma entrada cadastrada. Enquanto isso, o saldo previsto usa só as entradas que se repetem todo mês (as sugestões abaixo); resgates, transferências e reembolsos ficam fora.</Notice>
            : (
              <section aria-labelledby="entradas-previstas" className={panel}>
                <h2 id="entradas-previstas" className="font-bold">Entradas previstas</h2>
                <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_9rem_8rem_8rem_11rem] gap-3 border-b border-line pb-2 text-xs font-semibold text-muted xl:grid">
                  <span>Entrada prevista</span><span>Conta</span><span>{monthName}</span><span className="text-right">Valor</span><span />
                </div>
                <ul aria-label="Entradas previstas" className="flex flex-col divide-y divide-line">
                  {active.map((r) => {
                    const st = STATE[stateOf(r)]
                    return (
                      <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 xl:grid-cols-[minmax(0,1fr)_9rem_8rem_8rem_11rem]">
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{displayName(r.description)}</span>
                          <span className="block text-sm text-muted">Todo dia {r.day}{r.varies ? ' · varia' : ''}</span>
                        </span>
                        <span className="hidden truncate text-sm text-muted xl:block">{r.account_id ? accName.get(r.account_id) ?? '—' : '—'}</span>
                        <span className="order-3 xl:order-none"><Badge tone={st.tone}>{st.label}</Badge></span>
                        <Money cents={r.amount_cents} className="text-right font-semibold" />
                        <span className="order-4 flex justify-end gap-1 xl:order-none">
                          <Button type="button" variant="ghost" onClick={() => setEditing(fromRow(r))} aria-label={`Editar ${displayName(r.description)}`}>Editar</Button>
                          <Button type="button" variant="ghost" aria-label={`Arquivar ${displayName(r.description)}`}
                            onClick={() => archive.mutate({ id: r.id, archived: true }, { onSuccess: () => toast({ message: 'Entrada arquivada.' }) })}>Arquivar</Button>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

      {stopped.length > 0 && !editing && (
        <section aria-labelledby="entradas-pararam" className="flex flex-col gap-3 rounded-3xl bg-warn-bg p-4">
          <h2 id="entradas-pararam" className="text-lg font-bold">Parou?</h2>
          <ul className="flex flex-col gap-2">
            {stopped.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card p-3">
                <p className="min-w-0"><strong>{displayName(r.description)}</strong> não entrou nos últimos 2 meses. Continua no saldo previsto até você decidir.</p>
                <div className="flex gap-2">
                  <Button type="button" aria-label={`Arquivar ${displayName(r.description)}`}
                    onClick={() => archive.mutate({ id: r.id, archived: true }, { onSuccess: () => toast({ message: 'Entrada arquivada: saiu do saldo previsto.' }) })}>Arquivar</Button>
                  <Button type="button" variant="secondary" aria-label={`Continua: ${displayName(r.description)}`} onClick={() => prefs.dismiss(stoppedKey(r.id, outlook.month))}>Continua</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {suggestions.length > 0 && !editing && (
        <section aria-labelledby="sug-entradas" className="flex flex-col gap-3 rounded-3xl bg-card2 p-4">
          <h2 id="sug-entradas" className="text-lg font-bold">Encontramos entradas que se repetem</h2>
          <p className="-mt-2 text-sm text-muted">Apareceram em 2 meses ou mais, perto do mesmo dia (todo o histórico importado). Valor = o do meio dos últimos 3.</p>
          <ul className="flex flex-col gap-2">
            {suggestions.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card p-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{displayName(s.description)}</p>
                  <p className="text-sm text-muted">Perto do dia {s.day} · <Money cents={s.amountCents} />{s.varies ? ' (varia)' : ''}</p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" onClick={() => setEditing(fromSuggestion(s))} aria-label={`Criar entrada ${displayName(s.description)}`}>Criar entrada</Button>
                  <Button type="button" variant="secondary" onClick={() => prefs.dismiss(s.key)} aria-label={`Agora não: ${displayName(s.description)}`}>Agora não</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {archived.length > 0 && (
        <details className="rounded-3xl bg-card p-4">
          <summary className="min-h-11 cursor-pointer font-medium">Arquivadas ({archived.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {archived.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <span className="truncate">{displayName(r.description)}</span>
                <Button type="button" variant="secondary" onClick={() => archive.mutate({ id: r.id, archived: false })}>Voltar a usar</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )

  const side = (
    <Panel id="entradas-resumo" title={`Entradas de ${monthName}`} icon="wallet">
      <Tiles>
        <Tile label="Previsto"><Money cents={planned} /></Tile>
        <Tile label="Já entrou" tone="ok"><Money cents={got} /></Tile>
      </Tiles>
      {planned > 0 && <PaceBar pct={(got / planned) * 100} tone="ok" label={`Já entrou ${Math.round((got / planned) * 100)}% do previsto`} />}
      <Tiles>
        <Tile label="Falta entrar"><Money cents={planned - got} /></Tile>
        <Tile label="Atrasada" tone={late > 0 ? 'bad' : undefined}><Money cents={late} /></Tile>
      </Tiles>
      <p className="text-sm text-muted">O saldo previsto do Início usa estas entradas. Cadastre o que costuma entrar na sua conta; o app avisa se o saldo não for cobrir uma conta ou fatura.</p>
      {!editing && <Button type="button" className="w-fit" onClick={() => setEditing(newDraft())}>+ Nova entrada</Button>}
    </Panel>
  )

  return <TwoCol main={main} side={side} sideLabel="Resumo das entradas" />
}

function IncomeForm({ draft, accounts, onDone, onSaved }: { draft: Draft; accounts: { id: string; nickname: string }[]; onDone: () => void; onSaved: () => void }) {
  const save = useSaveIncomePlan()
  const toast = useToast()
  const [description, setDescription] = useState(draft.description)
  const [amount, setAmount] = useState(draft.amountCents !== null ? formatCents(draft.amountCents).replace('R$', '').trim() : '')
  const [varies, setVaries] = useState(draft.varies)
  const [day, setDay] = useState(String(draft.day))
  const [account, setAccount] = useState(draft.accountId ?? '')
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const cents = parseBRLToCents(amount)
    const d = Number(day)
    if (!description.trim()) return setError('Dê um nome para a entrada.')
    if (cents === null || cents <= 0) return setError('Valor inválido. Exemplo: 3.500,00')
    if (!Number.isInteger(d) || d < 1 || d > 31) return setError('O dia precisa ser de 1 a 31.')
    try {
      await save.mutateAsync({ ...(draft.id ? { id: draft.id } : {}), description: description.trim(), amount_cents: cents, varies, day: d, account_id: account || null })
      toast({ message: draft.id ? 'Entrada atualizada.' : 'Entrada cadastrada.' })
      onSaved()
      onDone()
    } catch {
      setError('Não foi possível salvar.')
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} aria-label={draft.id ? 'Editar entrada' : 'Nova entrada'}
      className="flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
      <Field label="Nome" value={description} maxLength={80} onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: Salário" />
      <Field label="Valor" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-5" checked={varies} onChange={(e) => setVaries(e.target.checked)} />
        O valor varia de um mês para o outro
      </label>
      <Field label="Dia em que costuma entrar" inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} />
      <p className="text-sm text-muted">Dias 29, 30 e 31 viram o último dia nos meses mais curtos.</p>
      {accounts.length > 0 && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Em qual conta (opcional)</span>
          <select className={selectClass} value={account} onChange={(e) => setAccount(e.target.value)}>
            <option value="">—</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
          </select>
        </label>
      )}
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>Salvar</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  )
}
