import { useState, type FormEvent } from 'react'
import { useCategories, useCategoryRules, useSaveCategory, useTransactions, type Category } from '../../data/finance'
import { useViewer } from '../../data/viewer'
import { CATEGORY_ICONS, COLOR_KEYS, buildTree, type CatNode } from '../../domain/categoryTree'
import { moveProblem } from '../../domain/ruleInsights'
import { useMedia } from '../../lib/useMedia'
import { CategoryDot } from '../CategoryIcon'
import { Sheet } from '../layout/Sheet'
import { TwoCol } from '../layout/TwoCol'
import { Panel, panel } from '../plan/parts'
import { useToast } from '../Toast'
import { Button, Notice } from '../ui'

export const COLOR_PT: Record<string, string> = {
  blue: 'azul', green: 'verde', orange: 'laranja', purple: 'roxo', cyan: 'ciano', pink: 'rosa', red: 'vermelho',
  amber: 'âmbar', teal: 'verde-água', indigo: 'anil', slate: 'cinza', lime: 'verde-limão',
}
const ICON_PT: Record<string, string> = {
  house: 'casa', cart: 'carrinho', utensils: 'talheres', car: 'carro', heart: 'coração', sparkles: 'brilho', bag: 'sacola',
  plane: 'avião', tv: 'tela', book: 'livro', paw: 'pata', percent: 'porcentagem', receipt: 'recibo', gift: 'presente',
  dots: 'outros', briefcase: 'maleta', trendingUp: 'gráfico subindo', wallet: 'carteira',
}
const input = 'min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-card px-3'

/** Ajustes › Categorias: grupos e subcategorias da casa (renomear, mover, ícone e cor, arquivar). Nada é apagado. */
export function Categorias({ householdId }: { householdId: string }) {
  const wide = useMedia('(min-width: 1024px)')
  const categories = useCategories()
  const save = useSaveCategory()
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [selected, setSelected] = useState<string | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [name, setName] = useState('')
  const cats = categories.data ?? []
  const all = cats.filter((c) => c.kind === kind)
  const tree = buildTree(all.filter((c) => !c.archived))
  const archived = all.filter((c) => c.archived)
  const group = tree.find((g) => g.id === selected) ?? null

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

  const editor = group && (
    <GroupEditor key={group.id} group={group} householdId={householdId} source={all} allowSubs={kind === 'expense'}
      onMove={setMoving} onClose={() => setSelected(null)} />
  )
  const main = (
    <>
      <div role="radiogroup" aria-label="Tipo de categoria" className="inline-flex w-fit rounded-full bg-card p-1 shadow-sm md:bg-card2 md:shadow-none">
        {(['expense', 'income'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => { setKind(k); setSelected(null) }}
            className={`min-h-11 rounded-full px-5 text-sm font-semibold ${kind === k ? 'bg-brand text-brand-ink' : 'text-muted'}`}>
            {k === 'expense' ? 'Gastos' : 'Receitas'}
          </button>
        ))}
      </div>
      <section aria-label="Grupos e subcategorias" className={`${panel} p-0 md:p-0`}>
        <p aria-hidden="true" className="rounded-t-3xl border-b border-line bg-card2 px-4 py-2.5 text-xs font-semibold text-muted">Grupo e subcategorias</p>
        <ul className="flex flex-col divide-y divide-line">
          {tree.map((g) => (
            <li key={g.id} className={`flex items-center gap-3 px-4 py-3 ${selected === g.id ? 'bg-card2' : ''}`}>
              <CategoryDot icon={g.icon} color={g.color} size={36} />
              <span className="min-w-0 flex-1">
                <strong className="block truncate">{g.name}</strong>
                <span className="block truncate text-sm text-muted">{g.children.map((c) => c.name).join(' · ') || 'Sem subcategorias'}</span>
              </span>
              <span className="hidden shrink-0 text-sm text-muted md:inline">{g.children.length} {g.children.length === 1 ? 'subcategoria' : 'subcategorias'}</span>
              <Button variant="secondary" className="shrink-0" aria-pressed={selected === g.id} onClick={() => setSelected(selected === g.id ? null : g.id)}>
                Editar<span className="sr-only"> grupo {g.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
  const side = (
    <>
      {wide && editor}
      <Panel id="novo-grupo-t" title={kind === 'expense' ? 'Novo grupo' : 'Nova receita'} icon="plus">
        <form onSubmit={addGroup} className="flex gap-2">
          <label className="sr-only" htmlFor="novo-grupo">Nome do novo grupo</label>
          <input id="novo-grupo" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Nome" className={input} />
          <Button type="submit" disabled={!name.trim() || save.isPending}>Criar</Button>
        </form>
        {save.isError && <p role="alert" className="text-sm text-bad">Não foi possível salvar (o nome já existe?).</p>}
      </Panel>
      {archived.length > 0 && (
        <Panel id="arquivadas" title={`Arquivadas · ${archived.length}`} icon="dots">
          <ul className="flex flex-col divide-y divide-line">
            {archived.map((c) => (
              <li key={c.id} className="flex min-h-12 items-center justify-between gap-2">
                <span className="min-w-0 truncate text-muted">{c.parent_id ? `${all.find((p) => p.id === c.parent_id)?.name ?? ''} › ` : ''}{c.name}</span>
                <Button variant="ghost" onClick={() => reactivate(c)}>Reativar<span className="sr-only"> {c.name}</span></Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Notice tone="info">As categorias são da casa: os dois veem os nomes, nunca os valores pessoais do outro.</Notice>
    </>
  )
  return (
    <>
      <TwoCol main={main} side={side} sideLabel="Editar grupo, novo grupo e arquivadas" sideAfter />
      {!wide && <Sheet open={group !== null} onClose={() => setSelected(null)} title={group ? `Editar ${group.name}` : ''}>{editor}</Sheet>}
      <MoverSub subId={moving} cats={cats} onClose={() => setMoving(null)} />
    </>
  )
}

function GroupEditor({ group, householdId, source, allowSubs, onMove, onClose }: {
  group: CatNode; householdId: string; source: Category[]; allowSubs: boolean; onMove: (id: string) => void; onClose: () => void
}) {
  const save = useSaveCategory()
  const toast = useToast()
  const [name, setName] = useState(group.name)
  const [icon, setIcon] = useState(group.icon)
  const [color, setColor] = useState(group.color)
  const [sub, setSub] = useState('')
  const row = (id: string) => source.find((c) => c.id === id)
  const g = row(group.id)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!g || !name.trim()) return
    save.mutate({ ...g, name: name.trim(), icon, color })
    // Subcategorias acompanham o ícone e a cor do grupo
    for (const k of group.children) { const r = row(k.id); if (r) save.mutate({ ...r, icon, color }) }
    toast({ message: 'Grupo salvo.' })
  }
  function addSub(e: FormEvent) {
    e.preventDefault()
    if (!sub.trim()) return
    save.mutate({ household_id: householdId, name: sub.trim(), kind: group.kind, parent_id: group.id, icon: group.icon, color: group.color },
      { onSuccess: () => setSub('') })
  }
  function archiveGroup() {
    if (!g) return
    // Arquivar o grupo arquiva as subcategorias também (nada é apagado)
    for (const c of group.children) { const r = row(c.id); if (r) save.mutate({ ...r, archived: true }) }
    save.mutate({ ...g, archived: true })
    onClose()
  }

  return (
    <section aria-label={`Editar grupo ${group.name}`} className={panel}>
      <h2 className="flex items-center gap-2 font-bold"><CategoryDot icon={icon} color={color} size={28} />{group.name}</h2>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Nome do grupo</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className={input} />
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
        <Button type="submit" className="w-fit" disabled={!name.trim()}>Salvar grupo</Button>
      </form>

      {allowSubs && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <h3 className="text-sm font-semibold text-muted">Subcategorias</h3>
          <ul className="flex flex-col divide-y divide-line">
            {group.children.map((c) => <SubRow key={c.id} c={row(c.id)} onMove={() => onMove(c.id)} />)}
          </ul>
          <form onSubmit={addSub} className="flex gap-2">
            <label className="sr-only" htmlFor={`sub-${group.id}`}>Nome da subcategoria</label>
            <input id={`sub-${group.id}`} value={sub} maxLength={40} onChange={(e) => setSub(e.target.value)} placeholder="Nome da subcategoria" className={input} />
            <Button type="submit" disabled={!sub.trim() || save.isPending}>Adicionar<span className="sr-only"> subcategoria em {group.name}</span></Button>
          </form>
        </div>
      )}
      <button type="button" onClick={archiveGroup} className="min-h-11 w-fit font-semibold text-bad hover:underline">Arquivar grupo<span className="sr-only"> {group.name}</span></button>
    </section>
  )
}

function SubRow({ c, onMove }: { c: Category | undefined; onMove: () => void }) {
  const save = useSaveCategory()
  const [name, setName] = useState(c?.name ?? '')
  if (!c) return null
  return (
    <li className="flex flex-wrap items-center gap-1 py-2">
      <label className="sr-only" htmlFor={`cat-${c.id}`}>Nome de {c.name}</label>
      <input id={`cat-${c.id}`} value={name} maxLength={40} onChange={(e) => setName(e.target.value)}
        onBlur={() => { if (name.trim() && name.trim() !== c.name) save.mutate({ ...c, name: name.trim() }) }} className={`${input} basis-40`} />
      <Button variant="ghost" className="shrink-0 px-3" onClick={onMove}>Mover<span className="sr-only"> {c.name}</span></Button>
      <Button variant="ghost" className="shrink-0 px-3" onClick={() => save.mutate({ ...c, archived: true })}>Arquivar<span className="sr-only"> {c.name}</span></Button>
    </li>
  )
}

/** Mover subcategoria para outro grupo do mesmo tipo: muda só o grupo; lançamentos, regras e orçamento seguem o id. */
function MoverSub({ subId, cats, onClose }: { subId: string | null; cats: Category[]; onClose: () => void }) {
  const { meId } = useViewer()
  const txs = useTransactions(meId)
  const rules = useCategoryRules(meId)
  const save = useSaveCategory()
  const toast = useToast()
  const [target, setTarget] = useState<string | null>(null)
  const sub = cats.find((c) => c.id === subId) ?? null
  const groups = cats.filter((c) => c.parent_id === null && !c.archived && c.kind === sub?.kind)
  const current = groups.find((g) => g.id === sub?.parent_id)
  const dest = groups.find((g) => g.id === target) ?? null
  const problem = sub && dest ? moveProblem(sub.id, dest.id, cats) : null
  const nTx = (txs.data ?? []).filter((t) => t.category_id === subId).length
  const nRules = (rules.data ?? []).filter((r) => r.category_id === subId).length
  const close = () => { setTarget(null); onClose() }

  return (
    <Sheet open={sub !== null} onClose={close} title={sub ? `Mover “${sub.name}”` : ''} side="center">
      {sub && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">Hoje está em <strong className="text-ink">{current?.name ?? '—'}</strong>. Escolha o novo grupo:</p>
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Novo grupo</legend>
            {groups.map((g) => (
              <label key={g.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand ${target === g.id ? 'border-brand bg-card2' : 'border-line'} ${g.id === current?.id ? 'opacity-60' : ''}`}>
                <input type="radio" name="mover-para" className="size-5 accent-[var(--color-brand)]" checked={target === g.id} disabled={g.id === current?.id} onChange={() => setTarget(g.id)} />
                <CategoryDot icon={g.icon} color={g.color} size={28} />
                <span>{g.name}{g.id === current?.id && ' (atual)'}</span>
              </label>
            ))}
          </fieldset>
          <Notice tone="info">
            {nTx === 1 ? 'Seu lançamento' : `Seus ${nTx} lançamentos`}, {nRules === 1 ? 'a regra' : `as ${nRules} regras`} e o orçamento de “{sub.name}” vão junto.
            {dest && <> Os gráficos e as médias passam a contar {sub.name} dentro de <strong>{dest.name}</strong>, inclusive nos meses anteriores.</>}
          </Notice>
          {problem && <Notice tone="bad">{problem}</Notice>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={close}>Cancelar</Button>
            <Button disabled={!dest || problem !== null || save.isPending} onClick={() => {
              if (!dest) return
              save.mutate({ ...sub, parent_id: dest.id, icon: dest.icon, color: dest.color }, {
                onSuccess: () => { toast({ message: `${sub.name} agora está em ${dest.name}.` }); close() },
                onError: () => toast({ message: 'Não foi possível mover. Tente de novo.' }),
              })
            }}>{dest ? `Mover para ${dest.name}` : 'Mover'}</Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
