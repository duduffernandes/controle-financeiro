import { useMemo, useState, type FormEvent } from 'react'
import { useAccounts, useCards, useSaveAccount, useSaveCard, useTransactions, toTx, type AccountRow, type CardRow } from '../data/finance'
import { useViewer } from '../data/viewer'
import { currentBalance } from '../domain/rules'
import { cardInvoices, invoiceMonthOf } from '../domain/planning'
import { Link } from 'react-router'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { ACCOUNT_TYPE_LABEL } from '../lib/labels'
import { formatCents, parseBRLToCents } from '../lib/money'
import { Money } from '../components/Money'
import { Button, Field, Notice, Section } from '../components/ui'
import { useToast } from '../components/Toast'

type AccountType = AccountRow['type']

function AccountForm({ initial, onDone }: { initial?: AccountRow; onDone: () => void }) {
  const save = useSaveAccount()
  const toast = useToast()
  const [institution, setInstitution] = useState(initial?.institution ?? '')
  const [nickname, setNickname] = useState(initial?.nickname ?? '')
  const [type, setType] = useState<AccountType>(initial?.type ?? 'checking')
  const [balance, setBalance] = useState(initial ? formatCents(initial.reference_balance_cents).replace('R$ ', '') : '')
  const [refDate, setRefDate] = useState(initial?.reference_date ?? todayInSaoPaulo())
  const [limit, setLimit] = useState(initial?.overdraft_limit_cents !== null && initial?.overdraft_limit_cents !== undefined ? formatCents(initial?.overdraft_limit_cents).replace('R$ ', '') : '')
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const cents = balance.trim() === '' ? 0 : parseBRLToCents(balance)
    if (cents === null) return setError('Saldo inválido. Exemplo: 1.234,56 ou -50,00')
    const limitCents = limit.trim() === '' ? null : parseBRLToCents(limit)
    if (limitCents !== null && limitCents < 0) return setError('O limite não pode ser negativo.')
    if (limit.trim() !== '' && limitCents === null) return setError('Limite inválido. Exemplo: 5.000,00')
    if (!institution.trim() || !nickname.trim()) return setError('Preencha banco e apelido.')
    try {
      await save.mutateAsync({
        ...(initial ? { id: initial.id } : {}),
        institution: institution.trim(), nickname: nickname.trim(), type,
        reference_balance_cents: cents, reference_date: refDate, overdraft_limit_cents: limitCents,
      })
      toast({ message: initial ? 'Conta atualizada.' : 'Conta cadastrada.' })
      onDone()
    } catch {
      setError('Não foi possível salvar.')
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Banco" value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Ex.: Itaú" maxLength={40} />
        <Field label="Apelido" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Ex.: Conta salário" maxLength={40} />
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Tipo</span>
          <select value={type} onChange={(e) => setType(e.target.value as AccountType)} className="min-h-11 rounded-xl border border-line bg-card px-3">
            {(Object.keys(ACCOUNT_TYPE_LABEL) as AccountType[]).map((t) => <option key={t} value={t}>{ACCOUNT_TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <Field label="Saldo em R$" inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="0,00"
          hint="Saldo no fim do dia informado ao lado" />
        <Field label="Na data" type="date" value={refDate} onChange={(e) => setRefDate(e.target.value)} />
        {(type === 'checking') && (
          <Field label="Limite da conta em R$ (opcional)" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="0,00"
            hint="Cheque especial. Vem sozinho ao importar o extrato do Itaú em PDF." />
        )}
      </div>
      <p className="text-sm text-muted">Nunca informe senha do banco. Não pedimos número de conta.</p>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>Salvar</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  )
}

function CardForm({ initial, accounts, onDone }: { initial?: CardRow; accounts: AccountRow[]; onDone: () => void }) {
  const save = useSaveCard()
  const toast = useToast()
  const [institution, setInstitution] = useState(initial?.institution ?? '')
  const [nickname, setNickname] = useState(initial?.nickname ?? '')
  const [last4, setLast4] = useState(initial?.last4 ?? '')
  const [closing, setClosing] = useState(String(initial?.closing_day ?? ''))
  const [due, setDue] = useState(String(initial?.due_day ?? ''))
  const [payAccount, setPayAccount] = useState(initial?.payment_account_id ?? accounts[0]?.id ?? '')
  const [limit, setLimit] = useState(initial?.credit_limit_cents !== null && initial?.credit_limit_cents !== undefined ? formatCents(initial?.credit_limit_cents).replace('R$ ', '') : '')
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const c = Number(closing)
    const d = Number(due)
    if (!institution.trim() || !nickname.trim()) return setError('Preencha banco e apelido.')
    if (last4 && !/^\d{4}$/.test(last4)) return setError('Informe só os 4 últimos dígitos, ou deixe em branco.')
    if (!(c >= 1 && c <= 31 && d >= 1 && d <= 31)) return setError('Dias de fechamento e vencimento entre 1 e 31.')
    const limitCents = limit.trim() === '' ? null : parseBRLToCents(limit)
    if (limit.trim() !== '' && (limitCents === null || limitCents < 0)) return setError('Limite inválido. Exemplo: 5.000,00')
    try {
      await save.mutateAsync({
        ...(initial ? { id: initial.id } : {}),
        institution: institution.trim(), nickname: nickname.trim(), last4: last4 || null,
        closing_day: c, due_day: d, payment_account_id: payAccount || null, credit_limit_cents: limitCents,
      })
      toast({ message: initial ? 'Cartão atualizado.' : 'Cartão cadastrado.' })
      onDone()
    } catch {
      setError('Não foi possível salvar.')
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Banco" value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Ex.: Nubank" maxLength={40} />
        <Field label="Apelido" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Ex.: Cartão principal" maxLength={40} />
        <Field label="4 últimos dígitos (opcional)" inputMode="numeric" maxLength={4} value={last4}
          onChange={(e) => setLast4(e.target.value.replace(/\D/g, ''))} hint="Nunca o número completo nem o CVV" />
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Fatura paga com</span>
          <select value={payAccount} onChange={(e) => setPayAccount(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3">
            <option value="">Não informar</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
          </select>
        </label>
        <Field label="Dia de fechamento" type="number" inputMode="numeric" min={1} max={31} value={closing} onChange={(e) => setClosing(e.target.value)} />
        <Field label="Dia de vencimento" type="number" inputMode="numeric" min={1} max={31} value={due} onChange={(e) => setDue(e.target.value)} />
        <Field label="Limite total em R$ (opcional)" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="0,00"
          hint="Vem sozinho ao importar a fatura do Itaú em PDF." />
      </div>
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>Salvar</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  )
}

export function Contas() {
  const { meId, readable, nameOf } = useViewer()
  const [owner, setOwner] = useState<string | null>(null)
  const ownerId = owner ?? meId
  const viewingOther = ownerId !== meId
  const accounts = useAccounts(ownerId)
  const cards = useCards(ownerId)
  const txs = useTransactions(ownerId)
  const saveAccount = useSaveAccount()
  const saveCard = useSaveCard()
  const [editing, setEditing] = useState<string | null>(null) // 'new-account' | 'new-card' | id

  const all = useMemo(() => (txs.data ?? []).map(toTx), [txs.data])
  const today = todayInSaoPaulo()
  const active = (accounts.data ?? []).filter((a) => !a.archived)
  const archived = (accounts.data ?? []).filter((a) => a.archived)
  const balances = active.map((a) => ({
    account: a,
    balance: currentBalance({ id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }, all),
  }))
  const totalBank = balances.reduce((s, b) => s + b.balance, 0)

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Contas e cartões</h1>

      {readable.length > 0 && meId && (
        <div role="radiogroup" aria-label="De quem" className="inline-flex w-fit rounded-3xl bg-card shadow-[var(--shadow-soft)] p-1">
          {[{ id: meId, name: 'Minhas' }, ...readable.map((p) => ({ id: p.id, name: p.name }))].map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={ownerId === p.id}
              onClick={() => { setOwner(p.id === meId ? null : p.id); setEditing(null) }}
              className={`min-h-11 rounded-lg px-4 text-sm ${ownerId === p.id ? 'bg-brand text-brand-ink' : ''}`}>
              {p.name}
            </button>
          ))}
        </div>
      )}
      {viewingOther && ownerId && <Notice tone="info">Você está vendo as contas de {nameOf(ownerId)}, sem poder editar.</Notice>}

      <Section title="Contas" id="contas">
        {accounts.isPending ? <p>Carregando…</p> : (
          <div className="flex flex-col gap-3">
            {balances.length > 0 && (
              <p className="text-sm text-muted">
                Saldo bancário somado: <Money cents={totalBank} className="font-semibold text-ink" />
                {' '}— o que de fato está nas contas, incluindo o que foi pago pela casa.
              </p>
            )}
            {balances.length === 0 && editing !== 'new-account' && (
              <Notice tone="info">Nenhuma conta cadastrada. Comece pela conta que você mais usa.</Notice>
            )}
            <ul className="divide-y divide-line rounded-3xl bg-card shadow-[var(--shadow-soft)] empty:hidden">
              {balances.map(({ account: a, balance }) => (
                <li key={a.id} className="px-4 py-3">
                  {editing === a.id ? (
                    <AccountForm initial={a} onDone={() => setEditing(null)} />
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{a.nickname}</p>
                        <p className="truncate text-sm text-muted">
                          {a.institution} · {ACCOUNT_TYPE_LABEL[a.type]} · saldo informado em {formatDateBR(a.reference_date)}
                        </p>
                        {a.overdraft_limit_cents !== null && <p className="text-sm text-muted">Limite da conta: <Money cents={a.overdraft_limit_cents} /></p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Money cents={balance} className="font-semibold" />
                        {!viewingOther && (
                          <Button variant="ghost" onClick={() => setEditing(a.id)} aria-label={`Editar ${a.nickname}`}>Editar</Button>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {!viewingOther && (editing === 'new-account'
              ? <AccountForm onDone={() => setEditing(null)} />
              : <div><Button variant="secondary" onClick={() => setEditing('new-account')}>+ Nova conta</Button></div>)}
            {archived.length > 0 && !viewingOther && (
              <details className="text-sm">
                <summary className="min-h-11 cursor-pointer py-2">Contas arquivadas ({archived.length})</summary>
                <ul className="flex flex-col gap-1">
                  {archived.map((a) => (
                    <li key={a.id} className="flex items-center justify-between">
                      {a.nickname}
                      <Button variant="ghost" onClick={() => saveAccount.mutate({ ...a, archived: false })}>Reativar</Button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </Section>

      <Section title="Cartões" id="cartoes">
        <div className="flex flex-col gap-3">
          {(cards.data ?? []).filter((c) => !c.archived).length === 0 && editing !== 'new-card' && (
            <Notice tone="info">Nenhum cartão cadastrado.</Notice>
          )}
          <ul className="divide-y divide-line rounded-3xl bg-card shadow-[var(--shadow-soft)] empty:hidden">
            {(cards.data ?? []).filter((c) => !c.archived).map((c) => {
              // Fatura do ciclo de hoje (pelo vencimento, igual ao Início), não a soma do mês do calendário
              const cycle = invoiceMonthOf(today, c.closing_day)
              const open = cardInvoices(all, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }, today).find((i) => i.month === cycle)?.total ?? 0
              return (
                <li key={c.id} className="px-4 py-3">
                  {editing === c.id ? (
                    <CardForm initial={c} accounts={active} onDone={() => setEditing(null)} />
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{c.nickname}{c.last4 ? ` •••• ${c.last4}` : ''}</p>
                        <p className="truncate text-sm text-muted">{c.institution} · fecha dia {c.closing_day} · vence dia {c.due_day}</p>
                        {c.credit_limit_cents !== null && <p className="text-sm text-muted">Limite: <Money cents={c.credit_limit_cents} /></p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-2 text-right">
                        <span className="flex flex-col text-xs leading-tight text-muted">fatura aberta <Money cents={open} className="text-sm font-semibold text-ink" /></span>
                        {!viewingOther && <Button variant="ghost" onClick={() => setEditing(c.id)} aria-label={`Editar ${c.nickname}`}>Editar</Button>}
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          {!viewingOther && (editing === 'new-card'
            ? <CardForm accounts={active} onDone={() => setEditing(null)} />
            : <div><Button variant="secondary" onClick={() => setEditing('new-card')}>+ Novo cartão</Button></div>)}
          <p className="text-sm text-muted">Todas as faturas (abertas, fechadas e futuras) ficam em <Link className="text-brand underline" to="/planejar?aba=parcelas">Planejamento → Parcelas e faturas</Link>.</p>
        </div>
      </Section>

      {!viewingOther && editing && editing !== 'new-account' && editing !== 'new-card' && (
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => {
            const a = active.find((x) => x.id === editing)
            const c = (cards.data ?? []).find((x) => x.id === editing)
            if (a) saveAccount.mutate({ ...a, archived: true })
            if (c) saveCard.mutate({ ...c, archived: true })
            setEditing(null)
          }}>Arquivar este item</Button>
        </div>
      )}
    </div>
  )
}
