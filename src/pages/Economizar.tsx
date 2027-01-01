import { useState } from 'react'
import { Fit } from '../components/Fit'
import { Link } from 'react-router'
import { Money } from '../components/Money'
import { useToast } from '../components/Toast'
import { Button, Pill } from '../components/ui'
import { Icon } from '../components/icons'
import { useDecideSuggestion } from '../data/finance'
import type { SaveView } from '../components/save/useSavings'
import type { Saving, SpendItem } from '../domain/savings'
import { formatDateBR } from '../lib/dates'
import { monthOf } from '../lib/months'

const addDays = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10)

/** Vou fazer / Adiar 30 dias / Ignorar uma sugestão (guarda só a decisão). */
export function useActOnSaving(view: SaveView, today: string) {
  const decide = useDecideSuggestion()
  const toast = useToast()
  const act = (sug: Saving, status: 'doing' | 'snoozed' | 'ignored') => {
    decide.mutate({
      upsert: {
        view, key: sug.key, status, snoozed_until: status === 'snoozed' ? addDays(today, 30) : null, title: sug.title,
        baseline_cents: sug.baseline, estimate_cents: sug.monthly, target: sug.target, started_on: today,
      },
    }, {
      onSuccess: () => toast({
        message: status === 'doing' ? 'Combinado! Vou acompanhar nos próximos meses.' : status === 'snoozed' ? 'Adiada por 30 dias.' : 'Não vou mostrar de novo.',
      }),
      onError: () => toast({ message: 'Não foi possível salvar.' }),
    })
  }
  return Object.assign(act, { busy: decide.isPending, decide })
}

export function SavingCard({ sug, view, itemsById, onAct, busy, compact = false }: {
  sug: Saving; view: SaveView; itemsById: Map<string, SpendItem>; onAct?: (s: 'doing' | 'snoozed' | 'ignored') => void; busy?: boolean; compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [more, setMore] = useState(false)
  const evidence = sug.evidence.map((id) => itemsById.get(id)).filter((i): i is SpendItem => i !== undefined)
    .sort((a, b) => b.date.localeCompare(a.date))
  const linkOf = (i: SpendItem) => (view === 'personal' ? `/lancamentos/${i.id}` : `/casa?mes=${monthOf(i.date)}#lista-casa`)
  const Tag = compact ? 'div' : 'li'
  return (
    <Tag className="flex min-w-0 flex-col gap-2 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ok-bg text-ok" aria-hidden="true"><Icon name="sparkles" size={22} /></span>
        <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
          <h3 className="min-w-0 font-bold">{sug.title}</h3>
          {compact && sug.monthly !== null && sug.yearly !== null && (
            <span className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
              <Pill kind="down_good">Economia de <Money cents={sug.yearly} />/ano</Pill>
              <span className="text-sm text-muted"><Money cents={sug.monthly} />/mês</span>
            </span>
          )}
        </div>
      </div>
      {!compact && sug.monthly !== null && sug.yearly !== null && (
        <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:max-w-md">
          <div className="min-w-0 rounded-2xl bg-ok-bg px-3 py-2"><dt className="text-xs font-semibold text-ok">Economia/mês</dt><dd className="num text-lg font-bold text-ok"><Fit><Money cents={sug.monthly} /></Fit></dd></div>
          <div className="min-w-0 rounded-2xl bg-ok-bg px-3 py-2"><dt className="text-xs font-semibold text-ok">Economia/ano</dt><dd className="num text-lg font-bold text-ok"><Fit><Money cents={sug.yearly} /></Fit></dd></div>
        </dl>
      )}
      <p className="text-sm">{sug.found}</p>
      <p className="text-sm"><strong>O que fazer:</strong> {sug.action}</p>
      {!compact && <p className="text-sm text-muted"><strong>A conta:</strong> {sug.math}</p>}
      {!compact && evidence.length > 0 && (
        <div>
          <Button variant="ghost" className="w-fit" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Esconder' : 'Ver'} os lançamentos ({evidence.length})
          </Button>
          {open && (
            <ul className="mt-1 flex flex-col divide-y divide-line text-sm">
              {evidence.map((i) => (
                <li key={i.id}>
                  <Link to={linkOf(i)} className="flex min-h-11 items-center justify-between gap-2 hover:bg-card2">
                    <span className="min-w-0 truncate">{formatDateBR(i.date)} · {i.description}</span>
                    <Money cents={i.cents} className="shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {onAct && !compact && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => onAct('doing')}>Vou fazer<span className="sr-only">: {sug.title}</span></Button>
          <Button variant="secondary" disabled={busy} onClick={() => onAct('snoozed')}>Adiar 30 dias<span className="sr-only">: {sug.title}</span></Button>
          <Button variant="ghost" disabled={busy} onClick={() => onAct('ignored')}>Ignorar<span className="sr-only">: {sug.title}</span></Button>
        </div>
      )}
      {onAct && compact && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => onAct('doing')}>Vou fazer</Button>
          <Button variant="secondary" aria-expanded={more} onClick={() => setMore(!more)}>
            Mais opções<span className="sr-only">: {sug.title}</span>
          </Button>
          {more && (
            <span className="flex w-full flex-wrap gap-2">
              <Button variant="ghost" disabled={busy} onClick={() => onAct('snoozed')}>Adiar 30 dias</Button>
              <Button variant="ghost" disabled={busy} onClick={() => onAct('ignored')}>Ignorar</Button>
            </span>
          )}
        </div>
      )}
    </Tag>
  )
}
