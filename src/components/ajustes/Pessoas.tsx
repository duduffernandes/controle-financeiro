import { useState, type FormEvent } from 'react'
import { COLOR_KEYS } from '../../domain/categoryTree'
import { DuplicatePersonError, usePeople, useSavePerson, type PersonRow } from '../../data/people'
import { Sheet } from '../layout/Sheet'
import { Panel } from '../plan/parts'
import { useToast } from '../Toast'
import { Button, Field } from '../ui'
import { COLOR_PT } from './Categorias'

/** Bolinha com a inicial e a cor da pessoa. */
export function PessoaChip({ person, size = 36 }: { person: Pick<PersonRow, 'name' | 'color'>; size?: number }) {
  return (
    <span aria-hidden="true" data-color={person.color} style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-full bg-[var(--dot-bg)] font-bold text-[var(--dot-fg)]">
      {person.name.trim().charAt(0).toUpperCase()}
    </span>
  )
}

/** Ajustes › Perfil › Pessoas: quem tem gastos pagos por mim ("A receber"). Só a própria pessoa vê. */
export function Pessoas({ ownerId }: { ownerId: string }) {
  const people = usePeople(ownerId)
  const [edit, setEdit] = useState<PersonRow | 'new' | null>(null)
  const all = people.data ?? []
  const active = all.filter((p) => !p.archived)
  const archived = all.filter((p) => p.archived)
  return (
    <Panel id="pessoas" title="Pessoas" icon="users" note="Só você vê">
      <p className="text-sm text-muted">Pessoas de quem você paga gastos e recebe de volta (aba “A receber” em Casa).</p>
      {active.length === 0 && !people.isLoading && <p className="text-sm text-muted">Nenhuma pessoa ainda.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {active.map((p) => (
          <li key={p.id} className="flex min-h-12 items-center justify-between gap-2 py-1">
            <span className="flex min-w-0 items-center gap-2"><PessoaChip person={p} size={32} /><span className="truncate font-semibold">{p.name}</span></span>
            <Button type="button" variant="ghost" onClick={() => setEdit(p)} aria-label={`Editar ${p.name}`}>Editar</Button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" className="w-fit" onClick={() => setEdit('new')}>+ Nova pessoa</Button>
      {archived.length > 0 && (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Arquivadas ({archived.length})</summary>
          <ul className="flex flex-col divide-y divide-line">
            {archived.map((p) => <Arquivada key={p.id} p={p} />)}
          </ul>
        </details>
      )}
      <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit === 'new' ? 'Nova pessoa' : 'Editar pessoa'}>
        {edit !== null && <PessoaForm key={edit === 'new' ? 'new' : edit.id} person={edit === 'new' ? null : edit} onDone={() => setEdit(null)} />}
      </Sheet>
    </Panel>
  )
}

function Arquivada({ p }: { p: PersonRow }) {
  const save = useSavePerson()
  const toast = useToast()
  return (
    <li className="flex min-h-12 items-center justify-between gap-2 py-1">
      <span className="flex min-w-0 items-center gap-2"><PessoaChip person={p} size={28} /><span className="truncate">{p.name}</span></span>
      <Button type="button" variant="ghost" disabled={save.isPending}
        onClick={() => save.mutate({ id: p.id, archived: false }, { onSuccess: () => toast({ message: `${p.name} voltou para a lista.` }) })}>
        Reativar
      </Button>
    </li>
  )
}

function PessoaForm({ person, onDone }: { person: PersonRow | null; onDone: () => void }) {
  const save = useSavePerson()
  const toast = useToast()
  const [name, setName] = useState(person?.name ?? '')
  const [color, setColor] = useState(person?.color ?? 'purple')
  const [error, setError] = useState<string | null>(null)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    save.mutate({ ...(person ? { id: person.id } : {}), name, color }, {
      onSuccess: () => { toast({ message: person ? 'Pessoa salva.' : `${name.trim()} adicionada.` }); onDone() },
      onError: (err) => setError(err instanceof DuplicatePersonError ? err.message : 'Não foi possível salvar. Tente de novo.'),
    })
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Nome" value={name} maxLength={40} required autoComplete="off"
        onChange={(e) => { setName(e.target.value); setError(null) }} error={error} />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Cor</legend>
        <div className="flex flex-wrap gap-1">
          {COLOR_KEYS.map((k) => (
            <label key={k} className="relative cursor-pointer">
              <input type="radio" name="cor-pessoa" value={k} checked={color === k} onChange={() => setColor(k)}
                aria-label={`Cor: ${COLOR_PT[k] ?? k}`} className="peer absolute inset-0 opacity-0" />
              <span data-color={k} className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--dot-bg)] ring-ink peer-checked:ring-2 peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-accent">
                <span className="h-5 w-5 rounded-full bg-[var(--dot-fg)]" />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!name.trim() || save.isPending}>Salvar</Button>
        {person && (
          <Button type="button" variant="secondary" disabled={save.isPending}
            onClick={() => save.mutate({ id: person.id, archived: true }, { onSuccess: () => { toast({ message: `${person.name} arquivada.` }); onDone() } })}>
            Arquivar
          </Button>
        )}
      </div>
      {person && <p className="text-xs text-muted">Arquivar tira a pessoa das escolhas; os gastos e recebimentos dela continuam.</p>}
    </form>
  )
}
