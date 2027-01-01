import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { displayName } from '../domain/cleanName'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import {
  toTx, useAccounts, useCards, useCategories, useDeleteTransactions, useInsertTransactions,
  useRestoreTransactions, useSaveRule, useTransactions, useUpdateTransaction, type TxInsert, type TxRow,
} from '../data/finance'
import { usePeople } from '../data/people'
import { DeQuem, type DeQuemValue } from '../components/lanc/DeQuem'
import { merchantKey } from '../domain/suggest'
import { useViewer } from '../data/viewer'
import { buildInstallments } from '../domain/rules'
import { suggestFromHistory } from '../domain/suggest'
import { topShortcuts, type Shortcut } from '../domain/shortcuts'
import type { Direction, Scope, TxKind } from '../domain/types'
import { todayInSaoPaulo, isIsoDate } from '../lib/dates'
import { KIND_LABEL } from '../lib/labels'
import { formatCents, parseBRLToCents } from '../lib/money'
import { Button, Field, Notice } from '../components/ui'
import { useToast } from '../components/Toast'
import { CategoryPicker } from '../components/CategorySelect'

const KINDS: TxKind[] = ['expense', 'income', 'transfer', 'refund', 'card_payment', 'settlement']

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick}
      className={`min-h-11 shrink-0 rounded-full border px-4 text-sm ${selected ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-ink'}`}>
      {children}
    </button>
  )
}

function Select({ label, value, onChange, children }: {
  label: string; value: string; onChange: (v: string) => void; children: ReactNode
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink">
        {children}
      </select>
    </label>
  )
}

export function Lancamento() {
  const { id } = useParams()
  const editing = id !== undefined
  const { meId, readable } = useViewer()
  const mine = useTransactions(meId)
  const otherOwner = readable[0]?.id ?? null
  const others = useTransactions(editing ? otherOwner : null)
  const existing = editing ? [...(mine.data ?? []), ...(others.data ?? [])].find((t) => t.id === id) ?? null : null
  // "/novo?de=<id>" = Duplicar: só lançamentos MEUS servem de modelo
  const [search] = useSearchParams()
  const fromId = editing ? null : search.get('de')
  const template = fromId ? (mine.data ?? []).find((t) => t.id === fromId) ?? null : null

  if (fromId && mine.isPending) return <p aria-live="polite">Carregando…</p>
  if (editing && (mine.isPending || (otherOwner !== null && others.isPending))) return <p aria-live="polite">Carregando…</p>
  if (editing && !existing) return <Notice tone="warn">Lançamento não encontrado ou sem permissão para ver.</Notice>
  return <LancamentoForm key={existing?.id ?? `novo-${template?.id ?? ''}`} existing={existing} template={template} history={mine.data ?? []} />
}

/** Formulário do lançamento. Na tela própria (`/novo`, `/lancamentos/:id`) ou na janela da lista (`onDone`). */
export function LancamentoForm({ existing, history: historyRows, onDone, template = null }: {
  existing: TxRow | null; history: TxRow[]; onDone?: () => void
  /** "Duplicar": começa com os dados de outro lançamento (data de hoje, sem parcela). */
  template?: TxRow | null | undefined
}) {
  const editing = existing !== null
  const seed = existing ?? template
  const navigate = useNavigate()
  const done = () => { if (onDone) onDone(); else void navigate('/lancamentos') }
  const toast = useToast()
  const { meId, canEdit } = useViewer()
  const ownerId = existing?.owner_id ?? meId
  const accounts = useAccounts(ownerId)
  const cards = useCards(ownerId)
  const categories = useCategories()

  const [kind, setKind] = useState<TxKind>(seed?.kind ?? 'expense')
  const [amountText, setAmountText] = useState(seed ? formatCents(seed.amount_cents).replace('R$ ', '') : '')
  const [description, setDescription] = useState(seed?.description ?? '')
  // Detalhamento: o que foi a compra, sem mudar o nome que veio do cartão ou do extrato (campo `notes`)
  const [detail, setDetail] = useState(seed?.notes ?? '')
  // undefined = a pessoa ainda não escolheu: usa a sugestão do histórico.
  // "+ Lançar gasto da casa" abre o Novo lançamento já em Casa (`/novo?casa=1`)
  const [search] = useSearchParams()
  const [scopeChoice, setScope] = useState<Scope | undefined>(seed?.scope ?? (search.get('casa') === '1' ? 'household' : undefined))
  const [sourceChoice, setSource] = useState<string | undefined>(
    seed ? (seed.card_id ? `card:${seed.card_id}` : `account:${seed.account_id ?? ''}`) : undefined,
  )
  const [categoryChoice, setCategoryId] = useState<string | null | undefined>(seed ? seed.category_id : undefined)
  const [paymentAccount, setPaymentAccount] = useState(seed?.kind === 'card_payment' ? seed.account_id ?? '' : '')
  const [transferTo, setTransferTo] = useState(seed?.transfer_account_id ?? '')
  const [direction, setDirection] = useState<Direction>(seed?.direction ?? 'out')
  const [date, setDate] = useState(existing?.date ?? todayInSaoPaulo())
  const [installments, setInstallments] = useState('1')
  const [dequem, setDequem] = useState<DeQuemValue>({ personId: seed?.person_id ?? null, personCents: seed?.person_cents ?? null })
  const [rememberPerson, setRememberPerson] = useState(false)
  // Trocou a categoria de um lançamento meu: oferece "Sempre assim nesta loja" (regra), sem ir em Ajustes
  const [rememberCat, setRememberCat] = useState(false)
  const people = usePeople(ownerId)
  const saveRule = useSaveRule()
  const [outsideAverage, setOutsideAverage] = useState(seed?.outside_average ?? false)
  const [error, setError] = useState<string | null>(null)
  const amountRef = useRef<HTMLInputElement>(null)

  const insert = useInsertTransactions()
  const update = useUpdateTransaction()
  const del = useDeleteTransactions()
  const restore = useRestoreTransactions()

  const activeAccounts = useMemo(
    () => (accounts.data ?? []).filter((a) => !a.archived || existing?.account_id === a.id),
    [accounts.data, existing],
  )
  const activeCards = useMemo(
    () => (cards.data ?? []).filter((c) => !c.archived || existing?.card_id === c.id),
    [cards.data, existing],
  )
  const catKind = kind === 'income' ? 'income' : 'expense'
  const usesCategory = kind === 'expense' || kind === 'income' || kind === 'refund'
  const canBeHousehold = kind === 'expense' || kind === 'refund'
  const allowsCard = kind === 'expense' || kind === 'refund'

  // Sugestões pelo histórico (valem até a pessoa escolher).
  const history = useMemo(() => historyRows.map(toTx), [historyRows])
  const suggestion = useMemo(() => suggestFromHistory(history, description, kind), [history, description, kind])
  const shortcuts = useMemo(() => (editing ? [] : topShortcuts(history, todayInSaoPaulo())), [editing, history])

  /** Atalho: preenche tudo com o último lançamento igual; a pessoa só confere o valor. */
  function applyShortcut(sc: Shortcut) {
    setKind(sc.kind)
    setDescription(sc.description)
    setScope(sc.scope)
    setSource(sc.cardId ? `card:${sc.cardId}` : `account:${sc.accountId ?? ''}`)
    setCategoryId(sc.categoryId)
    setAmountText(formatCents(sc.lastAmountCents).replace('R$ ', ''))
    setDate(todayInSaoPaulo())
    requestAnimationFrame(() => { amountRef.current?.focus(); amountRef.current?.select() })
  }
  const scope: Scope = scopeChoice ?? (canBeHousehold ? suggestion.scope ?? 'personal' : 'personal')
  const categoryId = categoryChoice !== undefined ? categoryChoice : usesCategory ? suggestion.categoryId : null
  const offerCatRule = editing && existing !== null && existing.owner_id === meId && usesCategory && categoryId !== null
    && categoryId !== existing.category_id && merchantKey(description) !== ''
  const suggestedSource = suggestion.source && (allowsCard || suggestion.source.startsWith('account:')) ? suggestion.source : null
  const source = sourceChoice ?? suggestedSource ?? (activeAccounts[0] ? `account:${activeAccounts[0].id}` : '')

  const amount = parseBRLToCents(amountText)
  const nInstallments = Number(installments)
  const isCardSource = source.startsWith('card:')

  function buildBase(): Omit<TxInsert, 'date' | 'amount_cents'> | null {
    const [type, sid] = source.split(':') as ['account' | 'card' | '', string | undefined]
    const base: Omit<TxInsert, 'date' | 'amount_cents'> = {
      kind,
      scope: canBeHousehold ? scope : 'personal',
      account_id: null,
      card_id: null,
      transfer_account_id: null,
      direction: kind === 'settlement' ? direction : null,
      category_id: usesCategory ? categoryId : null,
      description: description.trim() || KIND_LABEL[kind],
      notes: detail.trim() || null,
      installment_number: null,
      installment_total: null,
      outside_average: outsideAverage,
      // "A receber": só gasto/estorno pessoal; recebimento (settlement) mantém a pessoa que já tinha
      person_id: canBeHousehold && scope === 'personal' ? dequem.personId : kind === 'settlement' ? existing?.person_id ?? null : null,
      person_cents: canBeHousehold && scope === 'personal' && dequem.personId ? dequem.personCents : null,
    }
    if (kind === 'card_payment') {
      if (type !== 'card' || !sid || !paymentAccount) return null
      return { ...base, card_id: sid, account_id: paymentAccount }
    }
    if (!sid) return null
    if (type === 'card') {
      if (!allowsCard) return null
      base.card_id = sid
    } else base.account_id = sid
    if (kind === 'transfer') {
      if (!transferTo || transferTo === sid) return null
      base.transfer_account_id = transferTo
    }
    return base
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (amount === null || amount <= 0) return setError('Digite um valor maior que zero, por exemplo 25,90.')
    if (!isIsoDate(date)) return setError('Data inválida.')
    const base = buildBase()
    if (!base) return setError(kind === 'transfer' ? 'Escolha a conta de origem e uma de destino diferente.' : 'Escolha a conta ou o cartão.')
    if (base.person_cents != null && base.person_cents > amount) return setError(`A parte da pessoa é no máximo ${formatCents(amount)}.`)
    if (rememberCat && offerCatRule && base.category_id) {
      // Só o padrão e a categoria: uma regra que já exista guarda o nome, a pessoa e o Pessoal/Casa dela
      const pattern = merchantKey(base.description)
      if (pattern) saveRule.mutate({ pattern, category_id: base.category_id })
    }
    if (rememberPerson && base.person_id && !base.person_cents) {
      const pattern = merchantKey(base.description)
      if (pattern) saveRule.mutate({ pattern, category_id: base.category_id, scope: 'personal', kind: null, person_id: base.person_id })
    }
    try {
      if (editing && existing) {
        await update.mutateAsync({ id: existing.id, ...base, date, amount_cents: amount,
          installment_number: existing.installment_number, installment_total: existing.installment_total, needs_review: false,
          // Fatura informada pelo banco só vale enquanto continua no mesmo cartão
          invoice_due: base.card_id !== null && base.card_id === existing.card_id ? existing.invoice_due : null })
        toast({ message: 'Lançamento atualizado.' })
      } else if (kind === 'expense' && nInstallments > 1) {
        const group = crypto.randomUUID()
        const rows = buildInstallments(amount, nInstallments, date).map((p) => ({
          ...base, date: p.date, amount_cents: p.amountCents, installment_group_id: group,
          installment_number: p.installmentNumber, installment_total: p.installmentTotal,
        }))
        await insert.mutateAsync(rows)
        toast({ message: `${nInstallments} parcelas lançadas, uma por mês.` })
      } else {
        await insert.mutateAsync([{ ...base, date, amount_cents: amount }])
        toast({ message: 'Lançamento salvo.' })
      }
      done()
    } catch {
      setError('Não foi possível salvar. Verifique a conexão e tente de novo.')
    }
  }

  async function onDelete(all: boolean) {
    if (!existing) return
    const ids = all && existing.installment_group_id
      ? historyRows.filter((t) => t.installment_group_id === existing.installment_group_id).map((t) => t.id)
      : [existing.id]
    try {
      const removed = await del.mutateAsync(ids)
      toast({
        message: ids.length > 1 ? `${ids.length} parcelas excluídas.` : 'Lançamento excluído.',
        actionLabel: 'Desfazer',
        onAction: () => restore.mutate(removed),
      })
      done()
    } catch {
      setError('Não foi possível excluir.')
    }
  }

  const readOnly = editing && existing !== null && !canEdit(existing.owner_id)

  if (!editing && accounts.isSuccess && activeAccounts.length === 0 && activeCards.length === 0) {
    return (
      <Notice tone="info">
        Antes do primeiro lançamento, cadastre uma conta ou cartão.{' '}
        <button className="underline" onClick={() => void navigate('/contas')}>Cadastrar agora</button>
      </Notice>
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex min-w-0 flex-col gap-5" noValidate>
      {!onDone && <h1 className="text-3xl font-extrabold tracking-tight">{editing ? 'Editar lançamento' : 'Novo lançamento'}</h1>}
      {template && !editing && <p className="rounded-2xl bg-card2 px-4 py-2 text-sm">Cópia de “{template.description}”, com a data de hoje. Confira e salve.</p>}
      {readOnly && <Notice tone="info">Você pode ver este lançamento, mas não editar.</Notice>}

      <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-5">
        {shortcuts.length > 0 && (
          <div className="flex min-w-0 flex-col gap-2">
            <span id="atalhos-titulo" className="text-sm font-medium">Atalhos (os que você mais repete)</span>
            <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-labelledby="atalhos-titulo">
              {shortcuts.map((sc) => (
                <button key={sc.key} type="button" onClick={() => applyShortcut(sc)}
                  aria-label={`Atalho: ${displayName(sc.description)}, último valor ${formatCents(sc.lastAmountCents)}`}
                  className="flex min-h-11 shrink-0 flex-col items-start justify-center rounded-2xl bg-card px-3 py-1 text-left shadow-[var(--shadow-soft)] hover:bg-card2">
                  <span className="max-w-40 truncate text-sm font-semibold">{displayName(sc.description)}</span>
                  <span className="num text-xs text-muted">{formatCents(sc.lastAmountCents)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {/* Valor primeiro, teclado numérico */}
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Valor</span>
          <span className="flex items-baseline gap-2 border-b-2 border-line focus-within:border-brand">
            <span className="text-2xl text-muted">R$</span>
            <input ref={amountRef} autoFocus={!editing} inputMode="decimal" enterKeyHint="next" placeholder="0,00" value={amountText}
              onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,]/g, ''))}
              className="num w-full bg-transparent py-2 text-4xl font-semibold text-ink outline-none" aria-describedby="valor-dica" />
          </span>
          <span id="valor-dica" className="text-sm text-muted">Use vírgula para os centavos: 25,90</span>
        </label>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo">
          {KINDS.map((k) => <Chip key={k} selected={kind === k} onClick={() => setKind(k)}>{KIND_LABEL[k]}</Chip>)}
        </div>
        {kind === 'refund' && <p className="-mt-2 text-sm text-muted">Reembolso: alguém te devolveu o dinheiro de uma compra (ou a loja estornou). Fica na categoria do gasto e desconta dele; não conta como receita.</p>}
        {kind === 'income' && <p className="-mt-2 text-sm text-muted">Alguém te devolveu o dinheiro de uma compra? Use <button type="button" className="font-semibold text-brand underline underline-offset-2" onClick={() => setKind('refund')}>Reembolso</button>: assim desconta do gasto.</p>}

        {canBeHousehold && (
          <div role="radiogroup" aria-label="Pessoal ou Casa" className="grid grid-cols-2 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-1">
            {(['personal', 'household'] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={scope === s}
                onClick={() => setScope(s)}
                className={`min-h-11 rounded-lg text-sm font-medium ${scope === s ? 'bg-brand text-brand-ink' : 'text-ink'}`}>
                {s === 'personal' ? 'Pessoal' : 'Casa'}
              </button>
            ))}
          </div>
        )}
        {canBeHousehold && scope === 'household' && (
          <p className="-mt-3 text-sm text-muted">
            O outro membro verá só data, descrição, valor, categoria, parcela e quem pagou. Nunca banco ou cartão.
          </p>
        )}

        {canBeHousehold && (
          <DeQuem value={dequem} amountCents={amount} scope={scope} people={people.data ?? []} onChange={setDequem}
            extra={!dequem.personCents && (
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" className="h-5 w-5" checked={rememberPerson} onChange={(e) => setRememberPerson(e.target.checked)} />
                Lembrar para as próximas compras aqui
              </label>
            )} />
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Descrição" value={description} maxLength={120} placeholder="Ex.: Mercado, Farmácia"
            onChange={(e) => setDescription(e.target.value)} />
          <Field label="Detalhamento (opcional)" value={detail} maxLength={60} placeholder="Ex.: presente de aniversário"
            onChange={(e) => setDetail(e.target.value)} hint="Aparece ao lado da descrição. Só você vê." />
        </div>

        {kind === 'card_payment' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Cartão" value={source} onChange={(v) => setSource(v)}>
              <option value="">Escolha…</option>
              {activeCards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.nickname}</option>)}
            </Select>
            <Select label="Pago com a conta" value={paymentAccount} onChange={setPaymentAccount}>
              <option value="">Escolha…</option>
              {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
            </Select>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label={kind === 'transfer' ? 'De' : kind === 'income' ? 'Entrou em' : 'Conta ou cartão'} value={source}
              onChange={(v) => setSource(v)}>
              <option value="">Escolha…</option>
              <optgroup label="Contas">
                {activeAccounts.map((a) => <option key={a.id} value={`account:${a.id}`}>{a.nickname}</option>)}
              </optgroup>
              {allowsCard && activeCards.length > 0 && (
                <optgroup label="Cartões">
                  {activeCards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.nickname}</option>)}
                </optgroup>
              )}
            </Select>
            {kind === 'transfer' && (
              <Select label="Para" value={transferTo} onChange={setTransferTo}>
                <option value="">Escolha…</option>
                {activeAccounts.filter((a) => `account:${a.id}` !== source).map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
              </Select>
            )}
            {kind === 'settlement' && (
              <Select label="Sentido" value={direction} onChange={(v) => setDirection(v as Direction)}>
                <option value="out">Eu paguei o acerto</option>
                <option value="in">Eu recebi o acerto</option>
              </Select>
            )}
          </div>
        )}

        {usesCategory && (
          <CategoryPicker categories={categories.data ?? []} kind={catKind} value={categoryId} onChange={setCategoryId} />
        )}
        {offerCatRule && (
          <label className="-mt-2 flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={rememberCat} onChange={(e) => setRememberCat(e.target.checked)} />
            Sempre usar esta categoria para “{merchantKey(description)}” nas próximas importações
          </label>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          {kind === 'expense' && !editing && (
            <Field label="Parcelas" type="number" inputMode="numeric" min={1} max={72} value={installments}
              onChange={(e) => setInstallments(e.target.value)}
              hint={nInstallments > 1 && amount ? `${nInstallments}× de cerca de ${formatCents(Math.floor(amount / nInstallments))}, uma por mês` : 'À vista = 1'} />
          )}
        </div>
        {editing && existing?.installment_total && (
          <p className="text-sm text-muted">Parcela {existing.installment_number}/{existing.installment_total}. A alteração vale só para esta parcela.</p>
        )}
        {(kind === 'expense' || kind === 'refund') && (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={outsideAverage} onChange={(e) => setOutsideAverage(e.target.checked)} />
            Gasto eventual (viagem, IPVA…): fica fora da média, mas conta no total
          </label>
        )}
        {isCardSource && kind === 'expense' && nInstallments > 1 && (
          <p className="text-sm text-muted">Cada parcela conta no mês em que é cobrada, não o total de uma vez.</p>
        )}
      </fieldset>

      {error && <p role="alert" className="text-sm text-bad">{error}</p>}

      {!readOnly && (
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={insert.isPending || update.isPending}>
            {insert.isPending || update.isPending ? 'Salvando…' : 'Salvar'}
          </Button>
          <Button type="button" variant="ghost" onClick={() => { if (onDone) onDone(); else void navigate(-1) }}>Cancelar</Button>
          {editing && (
            <>
              {existing && existing.owner_id === meId && ['expense', 'income', 'refund'].includes(existing.kind) && (
                <Button type="button" variant="secondary" onClick={() => { onDone?.(); void navigate(`/novo?de=${existing.id}`) }}>Duplicar</Button>
              )}
              <Button type="button" variant="secondary" onClick={() => void onDelete(false)}>Excluir</Button>
              {existing?.installment_group_id && (
                <Button type="button" variant="secondary" onClick={() => void onDelete(true)}>Excluir todas as parcelas</Button>
              )}
            </>
          )}
        </div>
      )}
    </form>
  )
}
