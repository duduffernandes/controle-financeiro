import { useState, type FormEvent } from 'react'
import { useCategories, useSaveCategory, type Category } from '../data/finance'
import { CATEGORY_ICONS, COLOR_KEYS, buildTree, type CatNode } from '../domain/categoryTree'
import { CategoryDot } from './CategoryIcon'
import { Button, Section } from './ui'

const COLOR_PT: Record<string, string> = {
  blue: 'azul', green: 'verde', orange: 'laranja', purple: 'roxo', cyan: 'ciano', pink: 'rosa', red: 'vermelho',
  amber: 'âmbar', teal: 'verde-água', indigo: 'anil', slate: 'cinza', lime: 'verde-limão',
}
const ICON_PT: Record<string, string> = {
  house: 'casa', cart: 'carrinho', utensils: 'talheres', car: 'carro', heart: 'coração', sparkles: 'brilho', bag: 'sacola',
  plane: 'avião', tv: 'tela', book: 'livro', paw: 'pata', percent: 'porcentagem', receipt: 'recibo', gift: 'presente',
  dots: 'outros', briefcase: 'maleta', trendingUp: 'gráfico subindo', wallet: 'carteira',
}

const inputClass = 'min-h-11 min-w-0 grow rounded-xl border border-line bg-card px-3'

/** Ajustes › Categorias: grupos com subcategorias, ícone e cor do grupo. Nada é apagado, só arquivado. */
export function CategoriasAjustes({ householdId }: { householdId: string }) {
  const categories = useCategories()
  const save = useSaveCategory()
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [name, setName] = useState('')
  const all = (categories.data ?? []).filter((c) => c.kind === kind)
  const active = all.filter((c) => !c.archived)
  const archived = all.filter((c) => c.archived)
  const tree = buildTree(active)

  function addGroup(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    save.mutate({ household_id: householdId, name: name.trim(), kind }, { onSuccess: () => setName('') })
  }
  function reactivate(c: Category) {
    save.mutate({ ...c, archived: false })
    const parent = all.find((p) => p.id === c.parent_id)
    if (parent?.archived) save.mutate({ ...parent, archived: false })
  }

  return (
    <Section title="Categorias" id="categorias">
      <p className="mb-3 text-sm text-muted">
        Compartilhadas pela casa: os dois veem os nomes, nunca os valores pessoais. Cada grupo pode ter subcategorias.
      </p>
      <div role="radiogroup" aria-label="Tipo de categoria" className="mb-3 inline-flex rounded-full bg-card2 p-1">
        {(['expense', 'income'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
            className={`min-h-11 rounded-full px-4 text-sm font-semibold ${kind === k ? 'bg-brand text-brand-ink' : ''}`}>
            {k === 'expense' ? 'Gastos' : 'Receitas'}
          </button>
        ))}
      </div>

      <ul className="mb-4 flex flex-col gap-3">
        {tree.map((g) => <GroupRow key={g.id} group={g} householdId={householdId} allowSubs={kind === 'expense'}
          source={all} />)}
      </ul>

      <form onSubmit={addGroup} className="flex gap-2">
        <label className="sr-only" htmlFor="novo-grupo">Novo grupo</label>
        <input id="novo-grupo" value={name} maxLength={40} onChange={(e) => setName(e.target.value)}
          placeholder={kind === 'expense' ? 'Novo grupo' : 'Nova receita'} className={inputClass} />
        <Button type="submit" variant="secondary" disabled={!name.trim() || save.isPending}>Adicionar</Button>
      </form>
      {save.isError && <p role="alert" className="mt-2 text-sm text-bad">Não foi possível salvar (o nome já existe nesse grupo?).</p>}

      {archived.length > 0 && (
        <details className="mt-4 rounded-2xl bg-card2 p-3">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Arquivadas ({archived.length})</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {archived.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2">
                <span className="text-muted">{c.parent_id ? `${all.find((p) => p.id === c.parent_id)?.name ?? ''} › ` : ''}{c.name}</span>
                <Button variant="ghost" onClick={() => reactivate(c)}>Reativar <span className="sr-only">{c.name}</span></Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  )
}

function GroupRow({ group, householdId, allowSubs, source }: {
  group: CatNode; householdId: string; allowSubs: boolean; source: Category[]
}) {
  const save = useSaveCategory()
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [sub, setSub] = useState('')
  const row = (id: string) => source.find((c) => c.id === id)

  function addSub(e: FormEvent) {
    e.preventDefault()
    if (!sub.trim()) return
    save.mutate({ household_id: householdId, name: sub.trim(), kind: group.kind, parent_id: group.id, icon: group.icon, color: group.color },
      { onSuccess: () => { setSub(''); setAdding(false) } })
  }
  function archiveGroup() {
    const g = row(group.id)
    if (!g) return
    // Arquivar o grupo arquiva as subcategorias também (nada é apagado)
    for (const c of group.children) { const r = row(c.id); if (r) save.mutate({ ...r, archived: true }) }
    save.mutate({ ...g, archived: true })
  }

  return (
    <li className="rounded-3xl bg-card shadow-[var(--shadow-soft)] p-3">
      <div className="flex items-center gap-3">
        <CategoryDot icon={group.icon} color={group.color} size={40} />
        <h3 className="grow font-bold">{group.name}</h3>
        <Button variant="ghost" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          Editar<span className="sr-only"> grupo {group.name}</span>
        </Button>
      </div>

      {editing && <EditGroup group={group} onDone={() => setEditing(false)} onArchive={archiveGroup} source={source} />}

      {group.children.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 pl-2 sm:pl-12">
          {group.children.map((c) => <SubRow key={c.id} c={row(c.id)} />)}
        </ul>
      )}

      {allowSubs && (adding ? (
        <form onSubmit={addSub} className="mt-2 flex gap-2 sm:pl-12">
          <label className="sr-only" htmlFor={`sub-${group.id}`}>Nome da subcategoria</label>
          <input id={`sub-${group.id}`} autoFocus value={sub} maxLength={40} onChange={(e) => setSub(e.target.value)}
            placeholder="Nome da subcategoria" className={inputClass} />
          <Button type="submit" variant="secondary" disabled={!sub.trim() || save.isPending}>Adicionar</Button>
          <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancelar</Button>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)}
          aria-label={`Adicionar subcategoria em ${group.name}`}
          className="mt-2 min-h-11 rounded-full px-3 text-sm font-semibold text-brand hover:bg-card2 sm:ml-10">
          + Subcategoria
        </button>
      ))}
    </li>
  )
}

function SubRow({ c }: { c: Category | undefined }) {
  const save = useSaveCategory()
  const [name, setName] = useState(c?.name ?? '')
  if (!c) return null
  return (
    <li className="flex items-center gap-2">
      <label className="sr-only" htmlFor={`cat-${c.id}`}>Nome de {c.name}</label>
      <input id={`cat-${c.id}`} value={name} maxLength={40} onChange={(e) => setName(e.target.value)}
        onBlur={() => { if (name.trim() && name.trim() !== c.name) save.mutate({ ...c, name: name.trim() }) }}
        className={inputClass} />
      <Button variant="ghost" className="shrink-0 px-3" onClick={() => save.mutate({ ...c, archived: true })}>
        Arquivar<span className="sr-only"> {c.name}</span>
      </Button>
    </li>
  )
}

function EditGroup({ group, onDone, onArchive, source }: { group: CatNode; onDone: () => void; onArchive: () => void; source: Category[] }) {
  const save = useSaveCategory()
  const [name, setName] = useState(group.name)
  const [icon, setIcon] = useState(group.icon)
  const [color, setColor] = useState(group.color)
  const g = source.find((c) => c.id === group.id)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!g || !name.trim()) return
    save.mutate({ ...g, name: name.trim(), icon, color })
    // Subcategorias acompanham o ícone e a cor do grupo
    for (const k of group.children) { const r = source.find((c) => c.id === k.id); if (r) save.mutate({ ...r, icon, color }) }
    onDone()
  }

  return (
    <form onSubmit={submit} className="mt-3 flex flex-col gap-3 rounded-2xl bg-card2 p-3">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Nome do grupo</span>
        <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </label>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Ícone</legend>
        <div className="flex flex-wrap gap-1">
          {CATEGORY_ICONS.map((i) => (
            <label key={i} className="relative cursor-pointer">
              <input type="radio" name={`icon-${group.id}`} value={i} checked={icon === i} onChange={() => setIcon(i)}
                aria-label={`Ícone: ${ICON_PT[i] ?? i}`} className="peer absolute inset-0 opacity-0" />
              <span className="flex h-11 w-11 items-center justify-center rounded-full ring-brand peer-checked:ring-2 peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-accent">
                <CategoryDot icon={i} color={color} size={36} />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Cor</legend>
        <div className="flex flex-wrap gap-1">
          {COLOR_KEYS.map((k) => (
            <label key={k} className="relative cursor-pointer">
              <input type="radio" name={`color-${group.id}`} value={k} checked={color === k} onChange={() => setColor(k)}
                aria-label={`Cor: ${COLOR_PT[k] ?? k}`} className="peer absolute inset-0 opacity-0" />
              <span data-color={k} className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--dot-bg)] ring-ink peer-checked:ring-2 peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-accent">
                <span className="h-5 w-5 rounded-full bg-[var(--dot-fg)]" />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!name.trim()}>Salvar</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>
        <Button type="button" variant="ghost" className="ml-auto text-bad" onClick={onArchive}>Arquivar grupo</Button>
      </div>
    </form>
  )
}
