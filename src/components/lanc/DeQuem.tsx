import { useId, useState, type ReactNode } from 'react'
import type { PersonRow } from '../../data/people'
import { formatCents, parseBRLToCents } from '../../lib/money'
import { PessoaChip } from '../ajustes/Pessoas'

export interface DeQuemValue { personId: string | null; personCents: number | null }

/**
 * "De quem é este gasto?" (A receber). Só para gasto e estorno PESSOAIS: a parte da pessoa não conta
 * como gasto meu. Pessoa = o valor todo; "Só uma parte" pede quanto (no máximo o valor do lançamento).
 */
export function DeQuem({ value, amountCents, scope, people, onChange, extra }: {
  value: DeQuemValue
  amountCents: number | null
  scope: 'personal' | 'household'
  people: readonly PersonRow[]
  onChange: (v: DeQuemValue) => void
  extra?: ReactNode
}) {
  const id = useId()
  const [partOn, setPartOn] = useState(value.personCents !== null)
  const [partText, setPartText] = useState(value.personCents !== null ? formatCents(value.personCents).replace('R$ ', '') : '')
  const [capped, setCapped] = useState(false)
  const choices = people.filter((p) => !p.archived || p.id === value.personId)
  if (scope === 'household' || choices.length === 0) return null
  const chosen = choices.find((p) => p.id === value.personId) ?? null

  const choose = (personId: string | null) => {
    setPartOn(false); setPartText(''); setCapped(false)
    onChange({ personId, personCents: null })
  }
  const setPart = (text: string) => {
    const clean = text.replace(/[^\d.,]/g, '')
    const cents = parseBRLToCents(clean)
    const over = cents !== null && amountCents !== null && cents > amountCents
    setCapped(over)
    const final = over ? amountCents : cents
    setPartText(over && amountCents !== null ? formatCents(amountCents).replace('R$ ', '') : clean)
    onChange({ personId: value.personId, personCents: final !== null && final > 0 ? final : null })
  }
  // "Metade": divide ao meio (o centavo ímpar fica comigo)
  const half = () => {
    if (amountCents === null || !chosen) return
    const cents = Math.floor(amountCents / 2)
    setPartOn(true); setCapped(false)
    setPartText(formatCents(cents).replace('R$ ', ''))
    onChange({ personId: chosen.id, personCents: cents > 0 ? cents : null })
  }
  const chip = (selected: boolean) =>
    `flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm font-medium ${selected ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-ink'}`

  return (
    <div className="flex flex-col gap-2">
      <span id={`${id}-l`} className="text-sm font-medium">De quem é este gasto?</span>
      <div role="radiogroup" aria-labelledby={`${id}-l`} className="flex flex-wrap gap-2">
        <button type="button" role="radio" aria-checked={value.personId === null} onClick={() => choose(null)} className={chip(value.personId === null)}>Meu</button>
        {choices.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={value.personId === p.id} onClick={() => choose(p.id)} className={chip(value.personId === p.id)}>
            <PessoaChip person={p} size={24} />{p.name}
          </button>
        ))}
      </div>
      {chosen && (
        <div className="flex flex-col gap-2 rounded-2xl bg-card2 p-3">
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={partOn}
              onChange={(e) => { setPartOn(e.target.checked); setPartText(''); setCapped(false); onChange({ personId: chosen.id, personCents: null }) }} />
            Só uma parte
          </label>
          {amountCents !== null && amountCents > 1 && (
            <button type="button" onClick={half} aria-label={`Metade da ${chosen.name}`} className="min-h-11 self-start rounded-full bg-card px-4 text-sm font-semibold text-brand hover:brightness-95">
              Metade
            </button>
          )}
          {partOn && (
            <label className="flex flex-col gap-1 text-sm">
              <span aria-hidden="true" className="font-medium">Quanto é da {chosen.name}?</span>
              <input inputMode="decimal" aria-label={`Parte da ${chosen.name}`} value={partText} placeholder="0,00"
                onChange={(e) => setPart(e.target.value)} className="num min-h-11 w-40 rounded-xl border border-line bg-card px-3" />
              {capped && amountCents !== null && <span role="status" className="text-xs text-warn">No máximo {formatCents(amountCents)}</span>}
            </label>
          )}
          <p className="text-xs text-muted">
            {partOn ? 'Só essa parte' : 'O valor todo'} fica em “A receber” e não conta nos seus gastos. O saldo e a fatura não mudam.
          </p>
          {extra}
        </div>
      )}
    </div>
  )
}

/** Selo roxo na lista: "Da Mãe" (gasto todo), "R$ 80,00 da Mãe" (parte) ou "Recebimento · Mãe". */
export function SeloPessoa({ t, person }: {
  t: { kind: string; person_id?: string | null; person_cents?: number | null }
  person: Pick<PersonRow, 'name' | 'color'> | undefined
}) {
  if (!t.person_id || !person) return null
  const text = t.kind === 'settlement' ? `Recebimento · ${person.name}`
    : t.person_cents ? `${formatCents(t.person_cents)} da ${person.name}` : `Da ${person.name}`
  return (
    <span data-color={person.color} className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--dot-bg)] px-2 py-0.5 text-xs font-bold text-[var(--dot-fg)]">
      <span className="truncate">{text}</span>
    </span>
  )
}
