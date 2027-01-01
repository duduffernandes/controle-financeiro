import { usePeople } from '../../data/people'
import { displayName } from '../../domain/cleanName'
import { KIND_LABEL } from '../../lib/labels'
import { useMemo, useState, type FormEvent } from 'react'
import {
  toTx, useBulkUpdate, useRenameTransactions, useCategories, useCategoryRules, useDeleteRule, useEditRule, useSaveRule, useTransactions, type RuleKind,
  type Category, type CategoryRuleRow,
} from '../../data/finance'
import { useHomePrefs } from '../../data/homePrefs'
import { useViewer } from '../../data/viewer'
import { labelOf } from '../../domain/categoryTree'
import { ruleMatches, rulePattern } from '../../domain/ruleEditor'
import { applyRules } from '../../import/classify'
import { overlappingRules, suggestRules, unusedRules } from '../../domain/ruleInsights'
import { normalizeText } from '../../domain/search'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { useMedia } from '../../lib/useMedia'
import { Money } from '../Money'
import { SectionTabs } from '../layout/SectionTabs'
import { Sheet } from '../layout/Sheet'
import { TwoCol } from '../layout/TwoCol'
import { Badge, Panel, Tile, Tiles, panel } from '../plan/parts'
import { useToast } from '../Toast'
import { Button, Field, Notice } from '../ui'

type Scope = 'personal' | 'household' | null
interface Draft { id?: string; text: string; categoryId: string; scope: Scope; kind?: RuleKind | null; personId?: string | null; renameTo?: string | null }
type Filter = 'todas' | 'sobrepostas' | 'semuso'

const short = (id: string) => id.slice(0, 8)
// Chaves de "dispensado" (≤ 80 letras): ignorar sugestão, manter as duas sobrepostas, manter regra sem uso
export const dismissKeys = {
  suggestion: (pattern: string) => `regra-nao:${pattern}`,
  pair: (a: string, b: string) => `regra-par:${short(a)}|${short(b)}`,
  keep: (id: string) => `regra-uso:${short(id)}`,
}

/** Tudo o que as duas partes usam: regras, sugestões, sobrepostas e sem uso (já sem o que foi dispensado). */
export function useRegras() {
  const { meId } = useViewer()
  const rules = useCategoryRules(meId)
  const people = usePeople(meId)
  const txs = useTransactions(meId)
  const categories = useCategories()
  const { dismissed } = useHomePrefs()
  const today = todayInSaoPaulo()
  const list = rules.data ?? []
  const cats = categories.data ?? []
  const asRules = list.map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope, kind: r.kind, personId: r.person_id, renameTo: r.rename_to }))
  const ignored = new Set([...dismissed].filter((k) => k.startsWith('regra-nao:')).map((k) => k.slice(10)))
  const suggestions = suggestRules((txs.data ?? []).filter((t) => t.owner_id === meId && !t.needs_review)
    .map((t) => ({ description: t.description, kind: t.kind, categoryId: t.category_id, scope: t.scope })), asRules, ignored)
    .filter((s) => cats.some((c) => c.id === s.categoryId && !c.archived))
  const overlaps = overlappingRules(list)
  const pairs = overlaps.filter((o) => !dismissed.has(dismissKeys.pair(o.short.id, o.long.id)))
  const unused = unusedRules(list, today).filter((r) => !dismissed.has(dismissKeys.keep(r.id)))
  const used6 = list.length - unusedRules(list, today).length
  const peopleNames = new Map((people.data ?? []).map((x) => [x.id, x.name]))
  return { meId, list, cats, peopleNames, suggestions, overlaps, pairs, unused, used6, review: suggestions.length + pairs.length + unused.length, loading: rules.isPending }
}

/** Ajustes › Regras de importação: Revisar (sugestões, sobrepostas, sem uso) e Todas as regras. */
export function Regras({ part, onPart }: { part: 'revisar' | 'todas'; onPart: (p: 'revisar' | 'todas') => void }) {
  const r = useRegras()
  const wide = useMedia('(min-width: 1024px)')
  const [draft, setDraft] = useState<Draft | null>(null)
  const sub = [
    { id: 'revisar' as const, label: 'Revisar', badge: r.review },
    { id: 'todas' as const, label: `Todas as regras (${r.list.length})` },
  ]
  const side = (
    <>
      <Panel id="suas-regras" title="Suas regras" icon="gear">
        <Tiles>
          <Tile label="Regras">{r.list.length}</Tile>
          <Tile label="Usadas em 6 meses" tone="ok">{r.used6}</Tile>
          <Tile label="Sugestões" tone={r.suggestions.length > 0 ? 'warn' : undefined}>{r.suggestions.length}</Tile>
          <Tile label="Sem uso">{r.unused.length}</Tile>
        </Tiles>
        <p className="text-xs text-muted">Uma regra faz a importação escolher a categoria sozinha quando a descrição começa com o texto dela.</p>
      </Panel>
      <Panel id="como-funciona-regras" title="Como funciona" icon="info">
        <ul className="flex flex-col gap-2 text-sm text-muted">
          <li><strong className="text-ink">Sugestão:</strong> a mesma loja com a mesma categoria 3 vezes ou mais, sem regra.</li>
          <li><strong className="text-ink">Sobreposta:</strong> o texto de uma regra começa com o de outra. Vale a mais específica (a mais longa).</li>
          <li><strong className="text-ink">Sem uso:</strong> nenhuma compra combinou em 6 meses.</li>
        </ul>
      </Panel>
      <Button onClick={() => setDraft({ text: '', categoryId: '', scope: null })}>+ Nova regra</Button>
    </>
  )
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SectionTabs label="Partes das regras" tabs={sub} value={part} onChange={onPart} />
      <TwoCol main={part === 'revisar' ? <Revisar r={r} /> : <Todas r={r} wide={wide} onEdit={setDraft} />} side={side} sideLabel="Resumo das regras" sideAfter />
      <Sheet open={draft !== null} onClose={() => setDraft(null)} title={draft?.id ? 'Editar regra' : 'Nova regra'}>
        {draft && <RegraForm key={draft.id ?? 'nova'} draft={draft} cats={r.cats} meId={r.meId} onDone={() => setDraft(null)} />}
      </Sheet>
    </div>
  )
}

type R = ReturnType<typeof useRegras>
const upper = (p: string) => p.toUpperCase()

function Revisar({ r }: { r: R }) {
  const save = useSaveRule()
  const del = useDeleteRule()
  const toast = useToast()
  const { dismiss } = useHomePrefs()
  const [unmarked, setUnmarked] = useState<Set<string>>(() => new Set())
  const marked = r.unused.filter((u) => !unmarked.has(u.id))
  const name = (id: string) => labelOf(r.cats, id)
  const create = (s: (typeof r.suggestions)[number]) => save.mutateAsync({ pattern: s.pattern, category_id: s.categoryId, scope: s.scope })

  if (r.loading) return <p className="text-sm text-muted">Carregando…</p>
  if (r.review === 0) return <Notice tone="ok">Nada para revisar: suas regras estão em ordem.</Notice>
  return (
    <>
      {r.suggestions.length > 0 && (
        <Panel id="sugestoes-regras" title={`Sugestões de regras · ${r.suggestions.length}`} icon="sparkles" note="Lojas que você sempre categoriza igual">
          <ul className="flex flex-col divide-y divide-line">
            {r.suggestions.slice(0, 8).map((s) => (
              <li key={s.pattern} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="min-w-0">
                  <span className="block">“<strong>{upper(s.pattern)}</strong>” → {name(s.categoryId)} <Badge tone="muted">{s.scope === 'household' ? 'Casa' : 'Pessoal'}</Badge></span>
                  <span className="block text-sm text-muted">Você escolheu {name(s.categoryId)} {s.count} vezes para esta loja</span>
                </span>
                <span className="flex gap-1">
                  <Button disabled={save.isPending} onClick={() => void create(s).then(() => toast({ message: 'Regra criada.' }), () => toast({ message: 'Não foi possível criar a regra.' }))}>
                    Criar regra<span className="sr-only"> {s.pattern}</span>
                  </Button>
                  <Button variant="ghost" onClick={() => dismiss(dismissKeys.suggestion(s.pattern))}>Ignorar<span className="sr-only"> {s.pattern}</span></Button>
                </span>
              </li>
            ))}
          </ul>
          {r.suggestions.length > 1 && (
            <Button variant="secondary" className="w-fit" disabled={save.isPending} onClick={() => void (async () => {
              for (const s of r.suggestions) await create(s).catch(() => undefined)
              toast({ message: `${r.suggestions.length} regras criadas.` })
            })()}>Criar todas as {r.suggestions.length}</Button>
          )}
        </Panel>
      )}
      {r.pairs.length > 0 && (
        <Panel id="sobrepostas" title={`Regras sobrepostas · ${r.pairs.length}`} icon="risk" note="Uma regra está dentro de outra">
          <ul className="flex flex-col divide-y divide-line">
            {r.pairs.map((o) => (
              <li key={`${o.short.id}|${o.long.id}`} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <span className="min-w-0 flex-1 basis-64 text-sm">
                  <span className="block text-base">“<strong>{upper(o.short.pattern)}</strong>” → {ruleTarget(r.cats, o.short, r.peopleNames)}</span>
                  <span className="block text-base">“<strong>{upper(o.long.pattern)}</strong>” → {ruleTarget(r.cats, o.long, r.peopleNames)}</span>
                  <span className="text-muted">
                    Uma compra “{upper(o.long.pattern)} …” combina com as duas. Vale a mais específica: <strong className="text-ink">{ruleTarget(r.cats, o.long, r.peopleNames)}</strong>.
                    {o.sameCategory && ' As duas dão a mesma categoria: juntar apaga a mais longa.'}
                  </span>
                </span>
                <span className="flex gap-1">
                  {o.sameCategory && (
                    <Button disabled={del.isPending} onClick={() => del.mutate(o.long.id, { onSuccess: () => toast({ message: 'Regras juntadas.' }) })}>
                      Juntar<span className="sr-only"> {o.short.pattern} e {o.long.pattern}</span>
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => dismiss(dismissKeys.pair(o.short.id, o.long.id))}>Manter as duas<span className="sr-only"> {o.short.pattern} e {o.long.pattern}</span></Button>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {r.unused.length > 0 && (
        <Panel id="sem-uso" title={`Regras sem uso · ${r.unused.length}`} icon="dots" note="Nenhuma compra combinou nos últimos 6 meses">
          <ul className="flex flex-col divide-y divide-line">
            {r.unused.map((u) => (
              <li key={u.id} className="flex items-center gap-3 py-2">
                <input type="checkbox" className="size-5 shrink-0" checked={!unmarked.has(u.id)} aria-label={`Apagar a regra ${u.pattern}`}
                  onChange={(e) => setUnmarked((old) => { const n = new Set(old); if (e.target.checked) n.delete(u.id); else n.add(u.id); return n })} />
                <span className="min-w-0 flex-1">
                  <span className="block">“<strong>{upper(u.pattern)}</strong>” → {ruleTarget(r.cats, u, r.peopleNames)}</span>
                  <span className="block text-sm text-muted">{u.last_used_at ? `Último uso: ${formatDateBR(todayInSaoPaulo(new Date(u.last_used_at)))}` : `Nunca usada (criada em ${formatDateBR(todayInSaoPaulo(new Date(u.created_at)))})`}</span>
                </span>
                <Button variant="ghost" onClick={() => dismiss(dismissKeys.keep(u.id))}>Manter<span className="sr-only"> {u.pattern}</span></Button>
              </li>
            ))}
          </ul>
          <Button className="w-fit bg-bad text-white" disabled={marked.length === 0 || del.isPending} onClick={() => void (async () => {
            for (const u of marked) await del.mutateAsync(u.id).catch(() => undefined)
            toast({ message: `${marked.length} ${marked.length === 1 ? 'regra apagada' : 'regras apagadas'}.` })
          })()}>{marked.length === 1 ? 'Apagar a regra marcada' : `Apagar as ${marked.length} marcadas`}</Button>
        </Panel>
      )}
    </>
  )
}

/** O que a regra faz: a categoria e, quando lembra o tipo, "Sempre Transferência" (ideia 7). */
function ruleTarget(cats: Parameters<typeof labelOf>[0], x: Pick<CategoryRuleRow, 'category_id' | 'kind'> & { person_id?: string | null }, people?: ReadonlyMap<string, string>): string {
  // "A receber": regra de recebimento ou "sempre de <pessoa>"
  const who = x.person_id ? people?.get(x.person_id) ?? 'outra pessoa' : null
  if (x.kind === 'settlement' && who) return `Sempre recebimento da ${who}`
  const kind = x.kind && x.kind !== 'expense' ? `Sempre ${KIND_LABEL[x.kind]}` : null
  const base = !x.category_id ? kind : kind ? `${kind} · ${labelOf(cats, x.category_id)}` : labelOf(cats, x.category_id)
  return who ? (base ? `${base} · Da ${who}` : `Sempre da ${who}`) : base ?? '—'
}

function Todas({ r, wide, onEdit }: { r: R; wide: boolean; onEdit: (d: Draft) => void }) {
  const del = useDeleteRule()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('todas')
  const [cat, setCat] = useState('')
  const overlapIds = new Set(r.overlaps.flatMap((o) => [o.short.id, o.long.id]))
  const unusedIds = new Set(unusedRules(r.list, todayInSaoPaulo()).map((u) => u.id))
  const q = normalizeText(query)
  const shown = r.list
    .map((x) => ({ ...x, label: ruleTarget(r.cats, x, r.peopleNames) }))
    .filter((x) => (!q || normalizeText(x.pattern).includes(q) || normalizeText(x.label).includes(q))
      && (filter === 'todas' || (filter === 'sobrepostas' ? overlapIds.has(x.id) : unusedIds.has(x.id)))
      && (!cat || x.category_id === cat))
    .sort((a, b) => a.pattern.localeCompare(b.pattern, 'pt-BR'))
  const lastUse = (x: CategoryRuleRow) => {
    if (!x.last_used_at) return 'nunca'
    const d = todayInSaoPaulo(new Date(x.last_used_at))
    return d.slice(0, 4) === todayInSaoPaulo().slice(0, 4) ? formatDateBR(d).slice(0, 5) : `${d.slice(5, 7)}/${d.slice(0, 4)}`
  }
  const usedCats = [...new Set(r.list.flatMap((x) => (x.category_id ? [x.category_id] : [])))].map((id) => ({ id, label: labelOf(r.cats, id) })).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  const cols = 'md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_7.5rem_5rem_4rem_5.5rem_10.5rem] md:items-center md:gap-3'
  return (
    <>
      <section aria-label="Filtros das regras" className={`${panel} md:flex-row md:flex-wrap md:items-end`}>
        <div className="min-w-0 md:flex-1"><Field label="Buscar regra ou categoria" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <div role="radiogroup" aria-label="Mostrar" className="flex w-fit max-w-full flex-wrap gap-1 rounded-3xl bg-card2 p-1">
          {([['todas', 'Todas'], ['sobrepostas', 'Sobrepostas'], ['semuso', 'Sem uso']] as const).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={filter === id} onClick={() => setFilter(id)}
              className={`min-h-11 whitespace-nowrap rounded-full px-4 text-sm font-semibold ${filter === id ? 'bg-brand text-brand-ink' : 'text-muted'}`}>{label}</button>
          ))}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Categoria</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink">
            <option value="">Todas</option>
            {usedCats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
      </section>
      <section aria-label="Lista de regras" className={`${panel} p-0 md:p-0`}>
        {wide && (
          <div aria-hidden="true" className={`${cols} rounded-t-3xl border-b border-line bg-card2 px-4 py-2.5 text-xs font-semibold text-muted`}>
            <span>Começa com</span><span>Categoria</span><span>Tipo</span><span>Pessoal/Casa</span><span className="text-right">Usos</span><span>Último uso</span><span />
          </div>
        )}
        {shown.length === 0 ? <p className="p-4 text-sm text-muted">{r.list.length === 0 ? 'Nenhuma regra ainda. Crie uma ou, ao importar, marque “Lembrar para as próximas compras aqui”.' : 'Nenhuma regra com esse filtro.'}</p> : (
          <ul className="flex flex-col divide-y divide-line">
            {shown.map((x) => (
              <li key={x.id} className={`flex flex-col gap-1 px-4 py-3 ${cols}`}>
                <span className="min-w-0 break-words font-bold">{upper(x.pattern)}{' '}
                  {overlapIds.has(x.id) && <Badge tone="warn">Sobreposta</Badge>}{' '}{unusedIds.has(x.id) && <Badge tone="muted">Sem uso</Badge>}</span>
                <span className="min-w-0">
                  <span className="block truncate">{x.category_id ? labelOf(r.cats, x.category_id) : x.person_id || x.rename_to ? null : '—'}</span>
                  {x.rename_to && <span className="block truncate text-sm text-muted">Aparece como “{x.rename_to}”</span>}
                  {x.person_id && r.peopleNames.has(x.person_id) && (
                    <span className="block truncate text-sm font-semibold text-brand">
                      {x.kind === 'settlement' ? 'Sempre recebimento da' : 'Sempre da'} {r.peopleNames.get(x.person_id)}
                    </span>
                  )}
                </span>
                <span className="text-sm"><span className="md:sr-only text-muted">Tipo: </span>{x.kind ? KIND_LABEL[x.kind] : <span className="text-muted">Pelo extrato</span>}</span>
                <span className="text-sm text-muted">{x.scope === 'household' ? 'Casa' : x.scope === 'personal' ? 'Pessoal' : '—'}</span>
                <span className="num text-sm md:text-right"><span className="md:sr-only">Usos: </span>{x.use_count}</span>
                <span className="num text-sm text-muted"><span className="md:sr-only">Último uso: </span>{lastUse(x)}</span>
                <span className="flex gap-1 md:justify-end">
                  <Button variant="ghost" className="px-3" onClick={() => onEdit({ id: x.id, text: x.pattern, categoryId: x.category_id ?? '', scope: x.scope, kind: x.kind, personId: x.person_id, renameTo: x.rename_to })}>
                    Editar<span className="sr-only"> regra {x.pattern}</span>
                  </Button>
                  <Button variant="ghost" className="px-3" disabled={del.isPending} onClick={() => del.mutate(x.id)}>Apagar<span className="sr-only"> regra {x.pattern}</span></Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

/** Criar ou editar uma regra, com prévia e "aplicar aos que já existem" (muda só a categoria). */
const RULE_KINDS: readonly RuleKind[] = ['expense', 'income', 'refund', 'transfer', 'card_payment']

function RegraForm({ draft, cats, meId, onDone }: { draft: Draft; cats: Category[]; meId: string | null; onDone: () => void }) {
  const txs = useTransactions(meId)
  const save = useEditRule()
  const bulk = useBulkUpdate()
  const toast = useToast()
  const [text, setText] = useState(draft.text)
  const [categoryId, setCategoryId] = useState(draft.categoryId)
  const [scope, setScope] = useState<Scope>(draft.scope)
  const [kind, setKind] = useState<RuleKind | null>(draft.kind ?? null)
  const noCat = kind === 'transfer' || kind === 'card_payment' || kind === 'settlement'
  // "A receber": pessoa da regra (gasto sempre dela, ou o recebimento dela)
  const people = usePeople(meId)
  const activePeople = (people.data ?? []).filter((p) => !p.archived || p.id === draft.personId)
  const [personId, setPersonId] = useState<string | null>(draft.personId ?? null)
  const rename = useRenameTransactions()
  const [renameTo, setRenameTo] = useState(draft.renameTo ?? '')
  const [applyName, setApplyName] = useState(true)
  const personAllowed = kind === null || kind === 'expense' || kind === 'refund' || kind === 'settlement'
  const [apply, setApply] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const pattern = rulePattern(text)
  const options = useMemo(() => cats.filter((c) => !c.archived)
    .map((c) => ({ id: c.id, label: `${labelOf(cats, c.id)}${c.kind === 'income' ? ' (receita)' : ''}` }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')), [cats])
  const matches = useMemo(() => ruleMatches(pattern, categoryId,
    (txs.data ?? []).filter((t) => t.owner_id === meId).map((t) => ({ ...toTx(t), id: t.id, categoryId: t.category_id }))), [pattern, categoryId, txs.data, meId])

  // Lançamentos que pegam o nome (qualquer tipo), com a linha original para não perder nada
  const nameMatches = useMemo(() => {
    if (!pattern || !renameTo.trim()) return []
    const rule = [{ pattern, categoryId: null, scope: null }]
    return (txs.data ?? []).filter((t) => t.owner_id === meId && applyRules(t.description, rule) !== null && t.description !== renameTo.trim())
  }, [pattern, renameTo, txs.data, meId])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!pattern) return setError('Digite o começo da descrição, com letras (ex.: Farmácia).')
    if (!categoryId && !noCat && !renameTo.trim()) return setError('Escolha a categoria.')
    if (kind === 'settlement' && !personId) return setError('Escolha de quem é o recebimento.')
    try {
      await save.mutateAsync({ ...(draft.id ? { id: draft.id } : {}), pattern, category_id: noCat || !categoryId ? null : categoryId,
        scope: noCat || !categoryId ? null : scope, kind, person_id: personAllowed ? personId : null, rename_to: renameTo.trim() || null })
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      return setError(/duplicate|unique/i.test(msg) ? `Já existe uma regra para “${pattern}”. Edite a que existe.` : 'Não foi possível salvar. Verifique a conexão e tente de novo.')
    }
    if (applyName && nameMatches.length > 0) {
      try {
        await rename.mutateAsync({ name: renameTo, ids: nameMatches.map((t) => t.id) })
      } catch {
        toast({ message: 'Regra salva, mas não foi possível trocar o nome dos lançamentos antigos.' })
        return onDone()
      }
    }
    const ids = apply && !noCat && categoryId ? matches.toChange.map((t) => t.id) : []
    if (ids.length > 0) {
      try {
        await bulk.mutateAsync({ ids, patch: { category_id: categoryId, needs_review: false } })
      } catch {
        toast({ message: 'Regra salva, mas não foi possível mudar os lançamentos antigos.' })
        return onDone()
      }
    }
    toast({ message: ids.length > 0 ? `Regra salva. ${ids.length} ${ids.length === 1 ? 'lançamento mudou' : 'lançamentos mudaram'} de categoria.` : 'Regra salva.' })
    onDone()
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-3" aria-label={draft.id ? 'Editar regra' : 'Nova regra'}>
      <Field label="A descrição começa com" value={text} maxLength={60} onChange={(e) => setText(e.target.value)}
        placeholder="Ex.: Farmácia" hint={pattern ? `A regra procura: “${pattern}” (sem acento, até 3 palavras)` : 'Sem acento e até 3 palavras'} />
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Tipo (na importação do extrato da conta)</span>
        <select value={kind ?? ''} onChange={(e) => setKind(e.target.value === '' ? null : e.target.value as RuleKind)}
          className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink">
          <option value="">Pelo extrato (o app sugere)</option>
          {RULE_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          {(activePeople.length > 0 || kind === 'settlement') && <option value="settlement">Recebimento de uma pessoa (A receber)</option>}
        </select>
      </label>
      {personAllowed && activePeople.length > 0 && <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{kind === 'settlement' ? 'Recebimento de quem?' : 'De quem é o gasto? (A receber)'}</span>
        <select value={personId ?? ''} onChange={(e) => setPersonId(e.target.value === '' ? null : e.target.value)}
          className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink">
          <option value="">{kind === 'settlement' ? 'Escolha…' : 'Meu (não marcar)'}</option>
          {activePeople.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>}
      <Field label="Mostrar com o nome (opcional)" value={renameTo} maxLength={60} onChange={(e) => setRenameTo(e.target.value)}
        placeholder="Ex.: Banco Rendimentos" hint="Os lançamentos que a regra pega passam a aparecer com esse nome. O texto do banco continua guardado." />
      {nameMatches.length > 0 && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5" checked={applyName} onChange={(e) => setApplyName(e.target.checked)} />
          Trocar também o nome {nameMatches.length === 1 ? 'do lançamento que você já tem' : `dos ${nameMatches.length} lançamentos que você já tem`}
        </label>
      )}
      {!noCat && <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Categoria</span>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink">
          <option value="">Escolha…</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>}
      {!noCat && <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Pessoal ou Casa (na importação)</span>
        <select value={scope ?? ''} onChange={(e) => setScope(e.target.value === '' ? null : e.target.value as Scope)}
          className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink">
          <option value="">Não mudar</option>
          <option value="personal">Pessoal</option>
          <option value="household">Casa</option>
        </select>
      </label>}
      {pattern && (
        <div className="text-sm" aria-live="polite">
          {matches.all.length === 0 ? <p className="text-muted">Nenhum lançamento seu começa com “{pattern}” por enquanto.</p> : (
            <>
              <p>Esta regra pega <strong>{matches.all.length}</strong> {matches.all.length === 1 ? 'lançamento que você já tem' : 'lançamentos que você já tem'}{categoryId && <>, {matches.toChange.length} com outra categoria</>}:</p>
              <ul className="mt-1 flex flex-col text-muted">
                {matches.all.slice(0, 4).map((t) => (
                  <li key={t.id} className="flex justify-between gap-2"><span className="min-w-0 truncate">{formatDateBR(t.date)} · {displayName(t.description)}</span><Money cents={t.amountCents} className="shrink-0" /></li>
                ))}
              </ul>
              {categoryId && !noCat && matches.toChange.length > 0 && (
                <label className="mt-2 flex min-h-11 items-center gap-3">
                  <input type="checkbox" className="size-5" checked={apply} onChange={(e) => setApply(e.target.checked)} />
                  Aplicar também a {matches.toChange.length === 1 ? 'esse lançamento' : `esses ${matches.toChange.length} lançamentos`} (muda só a categoria)
                </label>
              )}
            </>
          )}
        </div>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending || bulk.isPending || rename.isPending}>Salvar regra</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  )
}
