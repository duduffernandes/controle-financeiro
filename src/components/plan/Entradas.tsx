import { useMemo, useState, type FormEvent } from 'react'
import { toTx, useAccounts, useTransactions } from '../../data/finance'
import { useHomePrefs } from '../../data/homePrefs'
import { toIncomePlan, useArchiveIncomePlan, useIncomePlans, useSaveIncomePlan, type IncomePlanRow } from '../../data/incomePlans'
import { useViewer } from '../../data/viewer'
import { receivedPlans, suggestIncomePlans, type IncomeSuggestion } from '../../domain/incomePlans'
import { todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { monthOf } from '../../lib/months'
import { Money } from '../Money'
import { useToast } from '../Toast'
import { Button, Field, Notice } from '../ui'
import { selectClass } from './common'

type Draft = { id?: string; /** Veio de uma sugestão: ao salvar, ela não volta */ suggestionKey?: string; description: string; amountCents: number | null; varies: boolean; day: number; accountId: string | null }

/** Planejar → Entradas: o que vai entrar na conta (salário, freelas...). Pessoal; usado no saldo previsto e no alerta. */
export function Entradas() {
  const { meId } = useViewer()
  const plans = useIncomePlans(meId)
  const txs = useTransactions(meId)
  const accounts = useAccounts(meId)
  const prefs = useHomePrefs()
  const archive = useArchiveIncomePlan()
  const toast = useToast()
  const [editing, setEditing] = useState<Draft | null>(null)
  const today = todayInSaoPaulo()

  const rows = useMemo(() => plans.data ?? [], [plans.data])
  const incomes = useMemo(() => (txs.data ?? []).map(toTx).filter((t) => t.kind === 'income')
    .map((t) => ({ date: t.date, amountCents: t.amountCents, description: t.description })), [txs.data])
  const suggestions = useMemo(() => suggestIncomePlans(incomes, rows.map(toIncomePlan), prefs.dismissed), [incomes, rows, prefs.dismissed])
  const received = useMemo(() => receivedPlans(rows.map(toIncomePlan), incomes, monthOf(today)), [rows, incomes, today])
  const active = rows.filter((r) => !r.archived)
  const archived = rows.filter((r) => r.archived)

  const fromSuggestion = (s: IncomeSuggestion): Draft =>
    ({ suggestionKey: s.key, description: s.description, amountCents: s.amountCents, varies: s.varies, day: s.day, accountId: null })
  const fromRow = (r: IncomePlanRow): Draft =>
    ({ id: r.id, description: r.description, amountCents: r.amount_cents, varies: r.varies, day: r.day, accountId: r.account_id })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="text-muted">
        Cadastre o que costuma entrar na sua conta. O app usa isso no saldo previsto e avisa se o saldo não for cobrir uma conta ou fatura.
      </p>

      {suggestions.length > 0 && !editing && (
        <section aria-labelledby="sug-entradas" className="flex flex-col gap-3 rounded-3xl bg-card2 p-4">
          <h2 id="sug-entradas" className="text-lg font-bold">Encontramos entradas que se repetem</h2>
          <ul className="flex flex-col gap-2">
            {suggestions.slice(0, 5).map((s) => (
              <li key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card p-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.description}</p>
                  <p className="text-sm text-muted">Perto do dia {s.day} · <Money cents={s.amountCents} />{s.varies ? ' (varia)' : ''}</p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" onClick={() => setEditing(fromSuggestion(s))} aria-label={`Criar entrada ${s.description}`}>Criar</Button>
                  <Button type="button" variant="secondary" onClick={() => prefs.dismiss(s.key)} aria-label={`Agora não: ${s.description}`}>Agora não</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {editing ? (
        <IncomeForm draft={editing} accounts={(accounts.data ?? []).filter((a) => !a.archived && (a.type === 'checking' || a.type === 'cash'))}
          onDone={() => setEditing(null)} onSaved={() => { if (editing.suggestionKey) prefs.dismiss(editing.suggestionKey) }} />
      ) : (
        <Button type="button" className="self-start" onClick={() => setEditing({ description: '', amountCents: null, varies: false, day: Number(today.slice(8)), accountId: null })}>
          + Nova entrada
        </Button>
      )}

      {plans.isPending ? <p aria-live="polite">Carregando…</p>
        : plans.isError ? <Notice tone="bad">Não foi possível carregar as entradas.</Notice>
          : active.length === 0 ? <Notice tone="info">Nenhuma entrada cadastrada. Enquanto isso, o saldo previsto usa a média do que entrou nos últimos meses.</Notice>
            : (
              <ul aria-label="Entradas previstas" className="flex flex-col gap-2">
                {active.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{r.description}</p>
                      <p className="text-sm text-muted">
                        Todo dia {r.day} · <Money cents={r.amount_cents} />{r.varies ? ' (varia)' : ''}
                        {received.has(r.id) ? ' · já entrou este mês' : ''}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button type="button" variant="secondary" onClick={() => setEditing(fromRow(r))} aria-label={`Editar ${r.description}`}>Editar</Button>
                      <Button type="button" variant="secondary" aria-label={`Arquivar ${r.description}`}
                        onClick={() => archive.mutate({ id: r.id, archived: true }, { onSuccess: () => toast({ message: 'Entrada arquivada.' }) })}>Arquivar</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

      {archived.length > 0 && (
        <details className="rounded-3xl bg-card p-4">
          <summary className="min-h-11 cursor-pointer font-medium">Arquivadas ({archived.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {archived.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <span className="truncate">{r.description}</span>
                <Button type="button" variant="secondary" onClick={() => archive.mutate({ id: r.id, archived: false })}>Voltar a usar</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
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
