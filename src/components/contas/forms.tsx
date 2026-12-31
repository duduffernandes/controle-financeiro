import { useState, type FormEvent } from 'react'
import { useSaveAccount, useSaveCard, type AccountRow, type CardRow } from '../../data/finance'
import { todayInSaoPaulo } from '../../lib/dates'
import { ACCOUNT_TYPE_LABEL } from '../../lib/labels'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { Button, Field } from '../ui'
import { useToast } from '../Toast'

/** Formulários de conta e de cartão (abrem numa janela). Nunca senha do banco, número de conta, número completo do cartão nem CVV. */
type AccountType = AccountRow['type']

export function AccountForm({ initial, onDone }: { initial?: AccountRow; onDone: () => void }) {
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
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-4">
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
        <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
      {initial && (
        <button type="button" className="min-h-11 w-fit font-semibold text-bad underline-offset-2 hover:underline" disabled={save.isPending}
          onClick={() => void save.mutateAsync({ ...initial, archived: true }).then(() => { toast({ message: `${initial.nickname} arquivada.` }); onDone() }, () => setError('Não foi possível arquivar.'))}>
          Arquivar esta conta
        </button>
      )}
    </form>
  )
}

export function CardForm({ initial, accounts, onDone }: { initial?: CardRow; accounts: AccountRow[]; onDone: () => void }) {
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
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-4">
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
        <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
      {initial && (
        <button type="button" className="min-h-11 w-fit font-semibold text-bad underline-offset-2 hover:underline" disabled={save.isPending}
          onClick={() => void save.mutateAsync({ ...initial, archived: true }).then(() => { toast({ message: `${initial.nickname} arquivado.` }); onDone() }, () => setError('Não foi possível arquivar.'))}>
          Arquivar este cartão
        </button>
      )}
    </form>
  )
}

