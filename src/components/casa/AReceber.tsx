import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAccounts, useDeleteTransactions, useSaveRule } from '../../data/finance'
import { RECEIPT_METHODS, useRecordReceipt, type PersonRow, type ReceiptMethod } from '../../data/people'
import { cleanName } from '../../domain/cleanName'
import { personShare, shareText, type PersonMonth } from '../../domain/receivables'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { monthLabel, type YearMonth } from '../../lib/months'
import { useMedia } from '../../lib/useMedia'
import { PessoaChip } from '../ajustes/Pessoas'
import { Icon } from '../icons'
import { Sheet } from '../layout/Sheet'
import { TwoCol } from '../layout/TwoCol'
import { Money } from '../Money'
import { Badge, Panel } from '../plan/parts'
import { ColumnChart } from '../charts'
import { useToast } from '../Toast'
import { Button, Field, Notice } from '../ui'
import { shareSummary } from './compartilhar'
import type { AReceberData, LinhaAReceber } from './useAReceber'

const STATUS: Record<PersonMonth['status'], [string, 'warn' | 'ok' | 'info' | 'muted']> = {
  open: ['Em aberto', 'warn'], partial: ['Falta parte', 'warn'], settled: ['✓ Acertado', 'ok'], credit: ['Crédito', 'info'], empty: ['Sem gastos', 'muted'],
}
const label = (description: string) => cleanName(description).name
const signedShare = (x: LinhaAReceber) => (x.tx.kind === 'refund' ? -personShare(x.tx) : personShare(x.tx))

/** Casa › A receber: gastos que paguei por outras pessoas, total do mês, compartilhar e registrar o recebimento. Só quem está logado vê. */
export function AReceber({ meId, d, month, selected, onSelect }: {
  meId: string; d: AReceberData; month: YearMonth; selected: string | null; onSelect: (id: string | null) => void
}) {
  const wide = useMedia('(min-width: 1024px)')
  const monthName = (monthLabel(month).split(' ')[0] ?? '').toLowerCase()
  const current = d.list.find((x) => x.person.id === selected) ?? null

  const aviso = (
    <p className="flex items-start gap-2 rounded-2xl bg-[#f1e9fc] px-4 py-3 text-sm font-semibold text-[#5a2fa8] dark:bg-[#2a2148] dark:text-[#c4b5fd]">
      <Icon name="eye" size={16} className="mt-0.5 shrink-0" />
      Só você vê esta aba. Esses gastos não contam nos seus gastos nem na média; o saldo e a fatura continuam iguais.
    </p>
  )
  if (d.loading) return <p className="text-sm text-muted">Carregando…</p>
  if (d.error) return <Notice tone="warn">Não foi possível carregar o “A receber”.</Notice>
  if (d.people.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {aviso}
        <Notice tone="info">
          Cadastre as pessoas de quem você paga gastos (mãe, irmã…) em{' '}
          <Link to="/ajustes?aba=perfil" className="font-semibold underline">Ajustes → Perfil → Pessoas</Link>.
          Depois, abra um lançamento e escolha “De quem é este gasto?”.
        </Notice>
      </div>
    )
  }

  const lista = (
    <Panel id="a-receber" title={`A receber em ${monthName}`} icon="users"
      note={<span className="num font-bold text-ink"><Money cents={d.totalOpen} />{d.owing.length > 0 && <span className="font-normal text-muted"> de {d.owing.length} {d.owing.length === 1 ? 'pessoa' : 'pessoas'}</span>}</span>}>
      {d.list.length === 0 ? (
        <p className="text-sm text-muted">Nenhum gasto de outra pessoa em {monthName}. Abra um lançamento e escolha “De quem é este gasto?”.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {d.list.map(({ person, m }) => {
            const [st, tone] = STATUS[m.status]
            const on = person.id === selected
            return (
              <li key={person.id}>
                <button type="button" onClick={() => onSelect(on ? null : person.id)} aria-pressed={on}
                  className={`flex min-h-16 w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-card2 ${on ? 'bg-card2' : ''}`}>
                  <PessoaChip person={person} size={40} />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate">{person.name}{person.archived && <> <Badge tone="muted">Arquivada</Badge></>}</strong>
                    <span className="block text-sm text-muted">
                      {m.count} {m.count === 1 ? 'gasto' : 'gastos'}
                      {m.previous > 0 && <> · Sobrou <Money cents={m.previous} /> de antes</>}
                      {m.received > 0 && <> · Recebido <Money cents={m.received} /></>}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <strong className="num"><Money cents={Math.abs(m.due)} /></strong>
                    <Badge tone={tone}>{st}</Badge>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )

  const sugestoes = d.ruleSuggestions.length > 0 && <SugestoesRegra d={d} />
  const detalhe = current && <Detalhe meId={meId} d={d} person={current.person} m={current.m} month={month} monthName={monthName} />
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {aviso}
      {sugestoes}
      {wide ? (
        <TwoCol main={lista} sideLabel="Detalhe da pessoa"
          side={detalhe ?? <p className="rounded-3xl bg-card px-4 py-6 text-sm text-muted shadow-[var(--shadow-soft)]">Escolha uma pessoa para ver os gastos, compartilhar o resumo e registrar o recebimento.</p>} />
      ) : (
        <>
          {lista}
          <Sheet open={current !== null} onClose={() => onSelect(null)} title={current ? current.person.name : ''}>{detalhe}</Sheet>
        </>
      )}
    </div>
  )
}

function Detalhe({ meId, d, person, m, month, monthName }: { meId: string; d: AReceberData; person: PersonRow; m: PersonMonth; month: YearMonth; monthName: string }) {
  const toast = useToast()
  const del = useDeleteTransactions()
  const [receiving, setReceiving] = useState(false)
  const { items, receipts } = d.detail(person.id)
  const shareItems = items.map((x) => ({ date: x.tx.date, label: label(x.tx.description), cents: signedShare(x) }))
  const total = m.previous + m.month
  const title = `Despesas de ${monthName} · ${person.name}`

  async function share() {
    try {
      const r = await shareSummary({ title, items: shareItems, previous: m.previous, total }, `despesas-${month}-${person.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.png`)
      if (r === 'downloaded') toast({ message: 'Imagem salva no aparelho.' })
    } catch {
      toast({ message: 'Não foi possível gerar a imagem.' })
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(shareText(person.name, monthName, shareItems, m.previous, total))
      toast({ message: 'Texto copiado.' })
    } catch {
      toast({ message: 'Não foi possível copiar.' })
    }
  }

  return (
    <section aria-label={`Gastos da ${person.name}`} className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
      <header className="flex items-center gap-3">
        <PessoaChip person={person} size={44} />
        <div className="min-w-0">
          <h3 className="truncate text-lg font-bold">{person.name}</h3>
          <p className="text-sm text-muted">{title.replace(` · ${person.name}`, '')}</p>
        </div>
      </header>
      <ul className="flex flex-col divide-y divide-line text-sm">
        {items.map((x) => (
          <li key={x.tx.id} className="flex min-h-11 items-center gap-2 py-1.5">
            <span className="num w-12 shrink-0 text-muted">{x.tx.date.slice(8, 10)}/{x.tx.date.slice(5, 7)}</span>
            <span className="min-w-0 flex-1 truncate">{label(x.tx.description)}{x.tx.personCents ? <span className="text-muted"> (parte)</span> : null}</span>
            <strong className="num"><Money cents={signedShare(x)} /></strong>
          </li>
        ))}
        {m.previous !== 0 && (
          <li className="flex min-h-11 items-center justify-between gap-2 py-1.5">
            <span className="text-muted">{m.previous > 0 ? 'Sobrou de antes' : 'Crédito de antes'}</span>
            <strong className="num"><Money cents={Math.abs(m.previous)} /></strong>
          </li>
        )}
        {receipts.map((x) => (
          <li key={x.tx.id} className="flex min-h-11 items-center gap-2 py-1.5 text-ok">
            <span className="min-w-0 flex-1">Recebido em {formatDateBR(x.tx.date)}{x.row.notes ? ` · ${x.row.notes}` : ''}</span>
            <strong className="num">− <Money cents={x.tx.amountCents} /></strong>
            {x.row.fingerprint === null && (
              <button type="button" className="min-h-11 px-2 text-xs font-semibold text-muted underline" disabled={del.isPending}
                onClick={() => del.mutate([x.tx.id], { onSuccess: () => toast({ message: 'Recebimento desfeito.' }) })}>
                Desfazer<span className="sr-only"> o recebimento de {formatDateBR(x.tx.date)}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between gap-2 border-t border-line pt-2">
        <strong>{m.due < 0 ? 'Crédito da pessoa' : 'Falta receber'}</strong>
        <strong className="num text-xl"><Money cents={Math.abs(m.due)} /></strong>
      </p>
      <Historico d={d} person={person} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => void share()} disabled={items.length === 0 && m.previous === 0}>Compartilhar resumo</Button>
        <Button type="button" variant="secondary" onClick={() => void copy()} disabled={items.length === 0 && m.previous === 0}>Copiar texto</Button>
        {m.due > 0 && <Button type="button" variant="secondary" onClick={() => setReceiving(true)}>✓ Registrar recebimento</Button>}
      </div>
      <p className="text-xs text-muted">A imagem é feita no seu aparelho e mostra só data, nome e valor. Nada de banco, cartão ou saldo.</p>
      <Sheet open={receiving} onClose={() => setReceiving(false)} title={`Recebimento da ${person.name}`} side="center">
        {receiving && <Recebimento meId={meId} person={person} due={m.due} onDone={() => setReceiving(false)} />}
      </Sheet>
    </section>
  )
}

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** Últimos 12 meses da pessoa: quanto foi dela por mês e quanto ela pagou. */
function Historico({ d, person }: { d: AReceberData; person: PersonRow }) {
  const h = d.history(person.id)
  const spent = h.reduce((s, x) => s + x.spent, 0)
  const received = h.reduce((s, x) => s + x.received, 0)
  const withData = h.filter((x) => x.spent > 0)
  const paidMonths = h.filter((x) => x.received > 0).length
  if (withData.length === 0 && paidMonths === 0) return null
  const avg = withData.length > 0 ? Math.round(spent / withData.length) : 0
  return (
    <details className="rounded-2xl bg-card2 px-3 py-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Últimos 12 meses</summary>
      <p className="pb-2 text-sm text-muted">
        Gastos da {person.name}: <strong className="num text-ink"><Money cents={spent} /></strong> · Recebido: <strong className="num text-ink"><Money cents={received} /></strong>
      </p>
      <ColumnChart caption={`Gastos da ${person.name} por mês`} height={140}
        average={{ cents: avg, label: 'Média dos meses com gastos' }}
        columns={h.map((x) => ({ key: x.month, label: MES[Number(x.month.slice(5, 7)) - 1] ?? x.month, cents: x.spent, tone: 'chart' as const }))} />
      <p className="pt-3 text-sm font-semibold">Quanto a {person.name} pagou por mês</p>
      <p className="pb-1 text-xs text-muted">Pagou em {paidMonths} de 12 meses{paidMonths > 0 ? <> · média de <Money cents={Math.round(received / paidMonths)} /> nos meses em que pagou</> : null}</p>
      <ColumnChart caption={`Pagamentos da ${person.name} por mês`} height={120} average={null}
        columns={h.map((x) => ({ key: x.month, label: MES[Number(x.month.slice(5, 7)) - 1] ?? x.month, cents: x.received, tone: 'ok' as const }))} />
    </details>
  )
}

/** "Sempre da X nesta loja?": cria a regra (mantém a categoria e o tipo de uma regra que já exista). */
function SugestoesRegra({ d }: { d: AReceberData }) {
  const toast = useToast()
  const save = useSaveRule()
  const byId = new Map(d.people.map((p) => [p.id, p]))
  return (
    <Panel id="a-receber-regras" title="Sugestão" icon="sparkles">
      <ul className="flex flex-col divide-y divide-line">
        {d.ruleSuggestions.slice(0, 3).map((x) => {
          const person = byId.get(x.personId)
          if (!person) return null
          const old = d.ruleFor(x.pattern)
          const store = cleanName(x.pattern.toUpperCase()).name
          const create = () => save.mutate(
            { pattern: x.pattern, category_id: old?.category_id ?? null, scope: 'personal', kind: old?.kind ?? null, person_id: person.id },
            { onSuccess: () => toast({ message: `Pronto: compras em ${store} vêm marcadas como da ${person.name}.` }),
              onError: () => toast({ message: 'Não foi possível criar a regra.' }) })
          return (
            <li key={x.pattern} className="flex flex-wrap items-center gap-3 py-2">
              <PessoaChip person={person} size={32} />
              <p className="min-w-0 flex-1 text-sm">
                Você marcou <strong>{x.count} compras em {store}</strong> como da {person.name}. Marcar sempre assim nas próximas?
              </p>
              <span className="flex gap-2">
                <Button type="button" onClick={create} disabled={save.isPending} aria-label={`Sempre da ${person.name} em ${store}`}>Sempre da {person.name}</Button>
                <Button type="button" variant="secondary" onClick={() => d.dismissRule(x.pattern)} aria-label={`Agora não: ${store}`}>Agora não</Button>
              </span>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function Recebimento({ meId, person, due, onDone }: { meId: string; person: PersonRow; due: number; onDone: () => void }) {
  const toast = useToast()
  const save = useRecordReceipt()
  const accounts = useAccounts(meId)
  const list = (accounts.data ?? []).filter((a) => !a.archived && (a.type === 'checking' || a.type === 'cash'))
  const [amountText, setAmountText] = useState(formatCents(due).replace('R$ ', ''))
  const [date, setDate] = useState(todayInSaoPaulo())
  const [method, setMethod] = useState<ReceiptMethod>('Pix')
  const [accountChoice, setAccount] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cash = list.find((a) => a.type === 'cash')
  const checking = list.find((a) => a.type === 'checking')
  const accountId = accountChoice ?? (method === 'Dinheiro' ? cash?.id : checking?.id) ?? list[0]?.id ?? ''
  const amount = parseBRLToCents(amountText)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (amount === null || amount <= 0) return setError('Digite um valor maior que zero.')
    if (!accountId) return setError('Cadastre uma conta em Contas e cartões.')
    save.mutate({ personId: person.id, amountCents: amount, date, accountId, method, name: person.name }, {
      onSuccess: () => {
        toast({ message: amount < due ? `Recebimento registrado. Falta ${formatCents(due - amount)}.` : 'Recebimento registrado.' })
        onDone()
      },
      onError: () => setError('Não foi possível salvar. Tente de novo.'),
    })
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="Valor recebido" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,]/g, ''))}
        hint={`Falta receber ${formatCents(due)}`} error={error} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Como recebeu</legend>
        <div role="radiogroup" aria-label="Como recebeu" className="flex flex-wrap gap-2">
          {RECEIPT_METHODS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={method === k} onClick={() => { setMethod(k); setAccount(null) }}
              className={`min-h-11 rounded-full border px-4 text-sm font-medium ${method === k ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card'}`}>{k}</button>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Entrou em
        <select value={accountId} onChange={(e) => setAccount(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3 text-base font-normal">
          {list.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
        </select>
      </label>
      <Field label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <p className="text-xs text-muted">Entra no saldo da conta, mas não conta como receita: é só o reembolso.</p>
      <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Salvando…' : 'Registrar'}</Button>
    </form>
  )
}
