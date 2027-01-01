import { Fragment, useState, type FormEvent } from 'react'
import { useAccounts, useAddSettlement, useCloseMonth, useDeleteSettlement, useReopenMonth } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { acertoShare, monthSummary, settle, type MonthSummary } from '../../domain/settlement'
import { shareSummary } from './compartilhar'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { monthLabel, monthOf, type YearMonth } from '../../lib/months'
import { TwoCol } from '../layout/TwoCol'
import { Money } from '../Money'
import { useToast } from '../Toast'
import { Button, Field, Notice } from '../ui'
import { Badge, Panel, panel } from '../plan/parts'
import type { CasaData } from './useCasa'

/** Casa › Acerto 50/50: meses (Fechar mês / Ver a conta), Pix de acerto, saldo pendente e registrar Pix. */
export function Acerto({ d, pixOpen }: { d: CasaData; pixOpen: boolean }) {
  const { a, b, name, owesText, shared, closes, settlements, pending, meId } = d
  const closeMonth = useCloseMonth()
  const reopen = useReopenMonth()
  const delPix = useDeleteSettlement()
  const toast = useToast()
  const [open, setOpen] = useState<YearMonth | null>(null)
  // Hora em que a tela abriu (para saber se ainda dá para reabrir o mês no mesmo dia)
  const [openedAt] = useState(() => Date.now())
  const current = monthOf(todayInSaoPaulo())

  const months = [...new Set([...shared.map((e) => monthOf(e.date)), ...closes.map((c) => c.month)])].sort().reverse()
  const rows = months.map((m) => {
    const s = monthSummary(shared, m, a, b)
    const closed = closes.find((c) => c.month === m) ?? null
    const snap = closed ? settle(closed.paid[a] ?? 0, closed.paid[b] ?? 0) : null
    return { m, s, closed, snap, changed: snap !== null && snap !== s.owed }
  })
  const changed = rows.filter((r) => r.changed)
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)
  /** "Camila → você": quem deve paga a quem tem a receber */
  const arrow = (owed: number) => (owed > 0 ? `${cap(name(b))} → ${name(a)}` : `${cap(name(a))} → ${name(b)}`)
  const short = (m: YearMonth) => monthLabel(m).split(' ')[0] ?? m

  async function onClose(m: YearMonth) {
    try {
      await closeMonth.mutateAsync(m)
      toast({ message: `${monthLabel(m)} fechado.` })
    } catch {
      toast({ message: 'Não foi possível fechar o mês.' })
    }
  }

  const saldoBox = (wideOnly: boolean) => (
      <section role="group" aria-label="Saldo pendente" className={`${panel} ${wideOnly ? 'hidden lg:flex' : 'lg:hidden'}`}>
        <h2 className="font-bold">Saldo pendente</h2>
        <p className="text-xs text-muted">Todos os meses, já descontando os Pix</p>
        <p className={`num text-3xl font-extrabold ${pending.total === 0 ? '' : 'text-ok'}`}><Money cents={Math.abs(pending.total)} /></p>
        <p className="font-semibold">{owesText(pending.total)}.</p>
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2">Ver a conta</summary>
          <p className="mb-1 text-muted">Valores positivos: {name(b)} deve a {name(a)}. Negativos: o contrário.</p>
          <table className="w-full">
            <tbody className="divide-y divide-line">
              <tr><td className="py-1">Meses fechados</td><td className="text-right"><Money cents={pending.closed} signed /></td></tr>
              <tr><td className="py-1">Ajustes após fechamento</td><td className="text-right"><Money cents={pending.adjustments} signed /></td></tr>
              <tr><td className="py-1">Meses abertos</td><td className="text-right"><Money cents={pending.open} signed /></td></tr>
              <tr><td className="py-1">Pix de acerto</td><td className="text-right"><Money cents={pending.pix} signed /></td></tr>
              <tr className="font-semibold"><td className="py-1">Total</td><td className="text-right"><Money cents={pending.total} signed /></td></tr>
            </tbody>
          </table>
        </details>
      </section>
  )

  const main = (
    <>
      {saldoBox(false)}
      {changed.map((r) => (
        <Notice key={r.m} tone="warn">
          {short(r.m)} mudou depois de fechado: a diferença de <Money cents={Math.abs(r.s.owed - (r.snap ?? 0))} /> entrou no saldo pendente, sem reescrever o mês.
        </Notice>
      ))}
      {rows.length === 0 ? <Notice tone="info">Nenhum gasto da casa ainda. Ao lançar, escolha Casa (50/50).</Notice> : (
        <section aria-labelledby="meses-acerto" className={`@container ${panel}`}>
          <h2 id="meses-acerto" className="font-bold">Meses</h2>
          <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_7rem_8rem] gap-3 border-b border-line pb-2 text-xs font-semibold text-muted @[46rem]:grid">
            <span>Mês</span><span className="text-right">Total</span><span className="text-right">{name(a) === 'você' ? 'Você' : name(a)} pagou</span>
            <span className="text-right">{name(b) === 'você' ? 'Você' : name(b)} pagou</span><span className="text-right">Acerto</span><span />
          </div>
          <ul className="flex flex-col divide-y divide-line">
            {rows.map(({ m, s, closed, snap }) => {
              const canReopen = closed !== null && closed.closed_by === meId && openedAt - Date.parse(closed.closed_at) < 86_400_000
              return (
                <Fragment key={m}>
                  <li className="flex flex-col gap-2 py-3 @[46rem]:grid @[46rem]:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_7rem_8rem] @[46rem]:items-center @[46rem]:gap-3">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                      <span className="whitespace-nowrap">{monthLabel(m)}</span>
                      {closed ? <Badge tone="ok">Fechado</Badge> : m === current ? <Badge tone="muted">Em andamento</Badge> : <Badge tone="warn">Aberto</Badge>}
                    </span>
                    <span className="num hidden text-right text-sm text-muted @[46rem]:block"><Money cents={s.total} /></span>
                    <span className="num hidden text-right text-sm text-muted @[46rem]:block"><Money cents={s.paidA} /></span>
                    <span className="num hidden text-right text-sm text-muted @[46rem]:block"><Money cents={s.paidB} /></span>
                    <span className="text-sm font-semibold @[46rem]:hidden">{owesText(s.owed)}
                      <span className="block text-xs font-normal text-muted">Total <Money cents={s.total} /> · {cap(name(a))} <Money cents={s.paidA} /> · {name(b)} <Money cents={s.paidB} /></span>
                    </span>
                    <span className="hidden text-right @[46rem]:block">
                      {s.owed === 0 ? <span className="text-muted">—</span> : (
                        <><Money cents={Math.abs(s.owed)} className="font-bold text-ok" />
                          <span className="block text-xs text-muted">{arrow(s.owed)}</span></>
                      )}
                    </span>
                    <span className="flex @[46rem]:justify-end">
                      {!closed && m < current ? (
                        <Button className="whitespace-nowrap" disabled={closeMonth.isPending} onClick={() => void onClose(m)}>Fechar mês<span className="sr-only"> de {monthLabel(m)}</span></Button>
                      ) : (
                        <Button variant="ghost" className="whitespace-nowrap" aria-expanded={open === m} onClick={() => setOpen(open === m ? null : m)}>Ver a conta<span className="sr-only"> de {monthLabel(m)}</span></Button>
                      )}
                    </span>
                  </li>
                  {open === m && (
                    <li className="flex flex-col gap-2 rounded-2xl bg-card2 p-3 text-sm">
                      <p>Conta: ({name(a)} pagou <Money cents={s.paidA} /> − {name(b)} pagou <Money cents={s.paidB} />) ÷ 2 = <strong><Money cents={Math.abs(s.owed)} /></strong>. Centavo ímpar fica com quem pagou mais.</p>
                      {closed && (
                        <p>Fechado em {formatDateBR(closed.closed_at.slice(0, 10))} por {name(closed.closed_by)}. No fechamento: total <Money cents={closed.total_cents} />
                          {snap !== null && snap !== s.owed && <>; mudou <Money cents={Math.abs(s.owed - snap)} /> depois (entrou como ajuste)</>}.</p>
                      )}
                      <Compartilhar month={m} s={s} a={a} b={b} />
                      {canReopen && (
                        <Button variant="ghost" className="w-fit" disabled={reopen.isPending}
                          onClick={() => reopen.mutate(m, { onError: (e) => toast({ message: e.message }) })}>Reabrir (engano)</Button>
                      )}
                    </li>
                  )}
                </Fragment>
              )
            })}
          </ul>
          <p className="text-xs text-muted">Fechar guarda os valores do mês. Mudanças depois disso viram ajuste no saldo pendente. Os dois podem fechar.</p>
        </section>
      )}

      {settlements.length > 0 && (
        <section aria-labelledby="pix-acerto" className={panel}>
          <h2 id="pix-acerto" className="font-bold">Pix registrados</h2>
          <ul className="flex flex-col divide-y divide-line text-sm">
            {settlements.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <strong className="block">{name(s.from_id) === 'você' ? 'Você' : name(s.from_id)} → {name(s.to_id)}</strong>
                  <span className="text-muted">{formatDateBR(s.date)}{s.note ? ` · ${s.note}` : ''}</span>
                </span>
                <span className="flex items-center gap-2">
                  <Money cents={s.amount_cents} className="font-semibold" />
                  {s.created_by === meId && (
                    <Button variant="ghost" disabled={delPix.isPending}
                      onClick={() => delPix.mutate(s.id, { onSuccess: () => toast({ message: 'Acerto desfeito.' }) })}>
                      Desfazer<span className="sr-only"> este acerto de {formatCents(s.amount_cents)}</span>
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )

  const side = (
    <>
      {saldoBox(true)}
      <Panel id="registrar-pix" title="Registrar Pix de acerto" icon="plus">
        <PixForm key={`${pending.total}-${pixOpen ? 1 : 0}`} a={a} b={b} suggested={pending.total} autoFocus={pixOpen} />
      </Panel>
    </>
  )

  return <TwoCol main={main} side={side} sideLabel="Saldo pendente e Pix de acerto" sideAfter />
}

/** Mandar o acerto do mês ao outro: imagem feita no aparelho ou texto (só o que os dois já veem). */
function Compartilhar({ month, s, a, b }: { month: YearMonth; s: MonthSummary; a: string; b: string }) {
  const { nameOf } = useViewer()
  const toast = useToast()
  const monthName = (monthLabel(month).split(' ')[0] ?? '').toLowerCase()
  const r = acertoShare(monthName, nameOf(a), nameOf(b), s)
  async function image() {
    try {
      const res = await shareSummary(r, `acerto-casa-${month}.png`)
      if (res === 'downloaded') toast({ message: 'Imagem salva no aparelho.' })
    } catch {
      toast({ message: 'Não foi possível gerar a imagem.' })
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(r.text)
      toast({ message: 'Texto copiado.' })
    } catch {
      toast({ message: 'Não foi possível copiar.' })
    }
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" onClick={() => void image()}>Compartilhar resumo<span className="sr-only"> de {monthLabel(month)}</span></Button>
      <Button type="button" variant="ghost" onClick={() => void copy()}>Copiar texto<span className="sr-only"> de {monthLabel(month)}</span></Button>
    </div>
  )
}

function PixForm({ a, b, suggested, autoFocus }: { a: string; b: string; suggested: number; autoFocus: boolean }) {
  const { meId, nameOf } = useViewer()
  const accounts = useAccounts(meId)
  const add = useAddSettlement()
  const toast = useToast()
  const other = meId === a ? b : a
  // Sentido sugerido: quem deve paga a quem tem a receber
  const [from, setFrom] = useState(suggested < 0 ? a : b)
  const [amount, setAmount] = useState(suggested === 0 ? '' : formatCents(Math.abs(suggested)).replace('R$', '').trim())
  const [date, setDate] = useState(todayInSaoPaulo())
  const [note, setNote] = useState('')
  const [accountId, setAccountId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const to = from === a ? b : a
  const name = (id: string) => (id === meId ? 'Eu' : nameOf(id))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const cents = parseBRLToCents(amount)
    if (cents === null || cents <= 0) return setError('Valor inválido. Exemplo: 165,00')
    try {
      await add.mutateAsync({ from_id: from, to_id: to, amount_cents: cents, date, note: note.trim() || null, myAccountId: accountId || null, meIsPayer: from === meId })
      toast({ message: 'Acerto registrado.' })
      setNote('')
    } catch {
      setError('Não foi possível registrar.')
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-3">
      <fieldset className="flex min-w-0 flex-col gap-1">
        <legend className="mb-1 text-sm font-medium">Quem pagou</legend>
        <div role="radiogroup" aria-label="Quem pagou" className="grid grid-cols-2 rounded-full bg-card2 p-1">
          {[meId ?? '', other].map((id) => (
            <button key={id} type="button" role="radio" aria-checked={from === id} onClick={() => setFrom(id)}
              className={`min-h-10 rounded-full px-3 text-sm font-semibold ${from === id ? 'bg-brand text-brand-ink' : 'text-muted'}`}>
              {name(id)} pagou
            </button>
          ))}
        </div>
      </fieldset>
      <Field label="Valor" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" autoFocus={autoFocus}
        {...(suggested !== 0 ? { hint: 'Já vem com o saldo pendente. Pode ser um valor parcial.' } : {})} error={error} />
      <Field label="Data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <Field label="Observação (opcional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Registrar também na minha conta (opcional)</span>
        <select className="min-h-11 rounded-xl border border-line bg-card px-3" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Não, só o acerto</option>
          {(accounts.data ?? []).filter((x) => !x.archived).map((x) => <option key={x.id} value={x.id}>{x.nickname}</option>)}
        </select>
        <span className="text-xs text-muted">Entra como “Pix de acerto” na sua conta: não é gasto nem receita, só acerta o saldo bancário. O outro não vê sua conta.</span>
      </label>
      <Button type="submit" disabled={add.isPending}>Registrar</Button>
    </form>
  )
}
