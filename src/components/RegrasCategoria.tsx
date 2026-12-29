import { useMemo, useState, type FormEvent } from 'react'
import { toTx, useBulkUpdate, useCategories, useCategoryRules, useDeleteRule, useEditRule, useTransactions, type Category } from '../data/finance'
import { labelOf } from '../domain/categoryTree'
import { normalizeText } from '../domain/search'
import { ruleMatches, rulePattern } from '../domain/ruleEditor'
import { useViewer } from '../data/viewer'
import { formatDateBR } from '../lib/dates'
import { Money } from './Money'
import { Button, Field, Notice } from './ui'
import { useToast } from './Toast'

type Scope = 'personal' | 'household' | null
interface Draft { id?: string; text: string; categoryId: string; scope: Scope }

/** Regras "fazer sempre assim": criar, editar, apagar e aplicar aos lançamentos que já existem. */
export function RegrasCategoria() {
  const { meId } = useViewer()
  const rules = useCategoryRules(meId)
  const categories = useCategories()
  const del = useDeleteRule()
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const cats = useMemo(() => categories.data ?? [], [categories.data])
  const name = (id: string) => labelOf(cats, id)

  const list = useMemo(() => {
    const q = normalizeText(query)
    return (rules.data ?? [])
      .map((r) => ({ ...r, label: labelOf(cats, r.category_id) }))
      .filter((r) => !q || normalizeText(r.pattern).includes(q) || normalizeText(r.label).includes(q))
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR') || a.pattern.localeCompare(b.pattern, 'pt-BR'))
  }, [rules.data, cats, query])

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        Na importação, um lançamento cuja descrição começa com o texto da regra recebe a categoria escolhida.
      </p>
      {draft ? (
        <RegraForm key={draft.id ?? 'nova'} draft={draft} cats={cats} meId={meId} onDone={() => setDraft(null)} />
      ) : (
        <div>
          <Button type="button" onClick={() => setDraft({ text: query, categoryId: '', scope: null })}>Nova regra</Button>
        </div>
      )}
      {(rules.data ?? []).length === 0 ? (
        <p className="text-sm text-muted">Nenhuma regra ainda. Crie uma acima ou, ao importar, marque “Fazer sempre assim”.</p>
      ) : (
        <>
          {(rules.data ?? []).length > 5 && (
            <Field label="Buscar regra" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Texto ou categoria" />
          )}
          <ul className="flex flex-col divide-y divide-line">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  “<strong>{r.pattern}</strong>” → {name(r.category_id)}
                  {r.scope === 'household' ? ' · Casa' : r.scope === 'personal' ? ' · Pessoal' : ''}
                </span>
                <span className="flex gap-1">
                  <Button type="button" variant="ghost" onClick={() => setDraft({ id: r.id, text: r.pattern, categoryId: r.category_id, scope: r.scope })}
                    aria-label={`Editar regra ${r.pattern}`}>Editar</Button>
                  <Button type="button" variant="ghost" onClick={() => del.mutate(r.id)} disabled={del.isPending}
                    aria-label={`Apagar regra ${r.pattern}`}>Apagar</Button>
                </span>
              </li>
            ))}
            {list.length === 0 && <li className="py-2 text-sm text-muted">Nenhuma regra com “{query}”.</li>}
          </ul>
        </>
      )}
    </div>
  )
}

function RegraForm({ draft, cats, meId, onDone }: { draft: Draft; cats: Category[]; meId: string | null; onDone: () => void }) {
  const txs = useTransactions(meId)
  const save = useEditRule()
  const bulk = useBulkUpdate()
  const toast = useToast()
  const [text, setText] = useState(draft.text)
  const [categoryId, setCategoryId] = useState(draft.categoryId)
  const [scope, setScope] = useState<Scope>(draft.scope)
  const [apply, setApply] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const pattern = rulePattern(text)
  const options = useMemo(() => cats.filter((c) => !c.archived)
    .map((c) => ({ id: c.id, label: `${labelOf(cats, c.id)}${c.kind === 'income' ? ' (receita)' : ''}` }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')), [cats])
  const matches = useMemo(() => ruleMatches(pattern, categoryId,
    (txs.data ?? []).filter((t) => t.owner_id === meId).map((t) => ({ ...toTx(t), id: t.id, categoryId: t.category_id }))), [pattern, categoryId, txs.data, meId])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!pattern) return setError('Digite o começo da descrição, com letras (ex.: Farmácia).')
    if (!categoryId) return setError('Escolha a categoria.')
    try {
      await save.mutateAsync({ ...(draft.id ? { id: draft.id } : {}), pattern, category_id: categoryId, scope })
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      return setError(/duplicate|unique/i.test(msg) ? `Já existe uma regra para “${pattern}”. Edite a que existe.` : 'Não foi possível salvar. Verifique a conexão e tente de novo.')
    }
    const ids = apply ? matches.toChange.map((t) => t.id) : []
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
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-3 rounded-2xl bg-card2 p-3" aria-label={draft.id ? 'Editar regra' : 'Nova regra'}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="A descrição começa com" value={text} maxLength={60} onChange={(e) => setText(e.target.value)}
          placeholder="Ex.: Farmácia" hint={pattern ? `A regra procura: “${pattern}” (sem acento, até 3 palavras)` : 'Sem acento e até 3 palavras'} />
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Categoria</span>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink">
            <option value="">Escolha…</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Pessoal ou Casa (na importação)</span>
          <select value={scope ?? ''} onChange={(e) => setScope(e.target.value === '' ? null : e.target.value as Scope)}
            className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink">
            <option value="">Não mudar</option>
            <option value="personal">Pessoal</option>
            <option value="household">Casa</option>
          </select>
        </label>
      </div>

      {pattern && (
        <div className="text-sm" aria-live="polite">
          {matches.all.length === 0 ? <p className="text-muted">Nenhum lançamento seu começa com “{pattern}” por enquanto.</p> : (
            <>
              <p>Esta regra pega <strong>{matches.all.length}</strong> {matches.all.length === 1 ? 'lançamento que você já tem' : 'lançamentos que você já tem'}{categoryId && <>, {matches.toChange.length} com outra categoria</>}:</p>
              <ul className="mt-1 flex flex-col text-muted">
                {matches.all.slice(0, 4).map((t) => (
                  <li key={t.id} className="flex justify-between gap-2"><span className="min-w-0 truncate">{formatDateBR(t.date)} · {t.description}</span><Money cents={t.amountCents} className="shrink-0" /></li>
                ))}
              </ul>
              {categoryId && matches.toChange.length > 0 && (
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
        <Button type="submit" disabled={save.isPending || bulk.isPending}>Salvar regra</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  )
}
