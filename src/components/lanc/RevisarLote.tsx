import { useMemo, useState } from 'react'
import { CategoryOptions } from '../CategorySelect'
import { CategoryDot } from '../CategoryIcon'
import { Money } from '../Money'
import { Button, Notice } from '../ui'
import { useToast } from '../Toast'
import { toTx, useBulkUpdate, useCategoryRules, useSaveRule, type Category, type TxRow } from '../../data/finance'
import { labelOf } from '../../domain/categoryTree'
import { groupForReview, type ReviewGroup } from '../../domain/reviewGroups'
import { suggestFromHistory } from '../../domain/suggest'
import { applyRules } from '../../import/classify'
import { autoCategory } from '../../import/autoCategory'
import type { Scope } from '../../domain/types'

const PAGE = 20
interface Choice { cat: string; scope: Scope; always: boolean }
const gid = (g: ReviewGroup) => `${g.kind}|${g.key}`

/**
 * "A revisar" agrupado por loja: a categoria sugerida já vem marcada, com mais duas opções e "Outra…";
 * Pessoal/Casa; "Lembrar para as próximas compras aqui" (cria a regra) e "Salvar os N".
 */
export function RevisarLote({ rows, history, categories, ownerId, own, wide }: {
  rows: TxRow[]
  /** Todos os lançamentos da pessoa (o que ela já escolheu antes vira sugestão) */
  history: TxRow[]
  categories: Category[]
  ownerId: string
  /** Vendo os próprios dados: aí dá para criar a regra */
  own: boolean
  wide: boolean
}) {
  const rules = useCategoryRules(ownerId)
  const bulk = useBulkUpdate()
  const saveRule = useSaveRule()
  const toast = useToast()
  const [shown, setShown] = useState(PAGE)
  const [choices, setChoices] = useState<Record<string, Partial<Choice>>>({})
  const [busy, setBusy] = useState(false)
  const { groups, popular } = useMemo(() => {
    const done = history.filter((t) => !t.needs_review && t.category_id !== null).map(toTx)
    const ruleList = (rules.data ?? []).map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope, kind: r.kind, personId: r.person_id, renameTo: r.rename_to }))
    // Ordem: regra > o que a pessoa já escolheu antes > palavra comum
    const list = groupForReview(rows.map((r) => ({ id: r.id, description: r.description, kind: r.kind, amountCents: r.amount_cents })), (d, kind) =>
      applyRules(d, ruleList)?.categoryId ?? suggestFromHistory(done, d, kind).categoryId ?? autoCategory(d, categories, kind))
    // As categorias mais usadas (opções rápidas além da sugerida)
    const count = new Map<string, number>()
    for (const t of done) if (t.categoryId) count.set(t.categoryId, (count.get(t.categoryId) ?? 0) + 1)
    const top = (kind: 'expense' | 'income') => categories.filter((c) => c.kind === kind && !c.archived)
      .sort((a, b) => (count.get(b.id) ?? 0) - (count.get(a.id) ?? 0)).map((c) => c.id)
    return { groups: list, popular: { expense: top('expense'), income: top('income') } }
  }, [rows, history, categories, rules.data])

  // Pessoal/Casa começa como já está (todos Casa → Casa)
  const scopeById = new Map(rows.map((r) => [r.id, r.scope]))
  const choiceOf = (g: ReviewGroup): Choice => ({
    cat: g.suggestion ?? '', scope: g.ids.every((i) => scopeById.get(i) === 'household') ? 'household' : 'personal', always: true, ...choices[gid(g)],
  })
  const set = (g: ReviewGroup, patch: Partial<Choice>) => setChoices((c) => ({ ...c, [gid(g)]: { ...c[gid(g)], ...patch } }))

  async function save(list: ReviewGroup[]) {
    const ready = list.filter((g) => choiceOf(g).cat)
    if (ready.length === 0) return
    setBusy(true)
    let n = 0
    try {
      for (const g of ready) {
        const ch = choiceOf(g)
        await bulk.mutateAsync({ ids: g.ids, patch: { category_id: ch.cat, needs_review: false, ...(g.kind === 'expense' ? { scope: ch.scope } : {}) } })
        if (own && ch.always && g.key) await saveRule.mutateAsync({ pattern: g.key, category_id: ch.cat, scope: g.kind === 'expense' && ch.scope === 'household' ? 'household' : null })
        n += g.ids.length
      }
      toast({ message: `${n} ${n === 1 ? 'lançamento revisado' : 'lançamentos revisados'}.` })
    } catch {
      toast({ message: 'Não foi possível salvar. Tente de novo.' })
    } finally {
      setBusy(false)
    }
  }

  if (groups.length === 0) return <Notice tone="ok">Nada para revisar agrupado. Use “Um a um” para os demais.</Notice>
  const visible = groups.slice(0, shown)
  const readyCount = visible.filter((g) => choiceOf(g).cat).reduce((s, g) => s + g.ids.length, 0)
  return (
    <section aria-label="A revisar, agrupados por loja" className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {visible.map((g) => {
          const ch = choiceOf(g)
          const n = g.ids.length
          const quick = [...new Set([g.suggestion, ...popular[g.kind]].filter((x): x is string => !!x))].slice(0, 3)
          const id = `rev-${gid(g)}`
          return (
            <li key={gid(g)} className="flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 id={id} className="min-w-0 truncate font-bold">{g.label}</h3>
                <span className="text-sm text-muted">{n} {n === 1 ? 'lançamento' : 'lançamentos'}{g.kind === 'income' ? ' · receita' : ''} · <Money cents={g.total} /></span>
              </div>
              <p className="-mt-2 text-sm text-muted">{g.suggestion ? 'Sugestão pela descrição' : 'Escolha a categoria'} (vale para {n === 1 ? 'ele' : `os ${n}`}):</p>
              <div className="flex flex-wrap items-center gap-2">
                <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
                  {quick.map((c) => {
                    const cat = categories.find((x) => x.id === c)
                    return (
                      <button key={c} type="button" role="radio" aria-checked={ch.cat === c} onClick={() => set(g, { cat: c })}
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold ${ch.cat === c ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card hover:bg-card2'}`}>
                        {cat && <CategoryDot icon={cat.icon} color={cat.color} size={20} />}{labelOf(categories, c)}
                      </button>
                    )
                  })}
                </div>
                <label className="inline-flex">
                  <span className="sr-only">Outra categoria para {g.label}</span>
                  <select value={quick.includes(ch.cat) ? '' : ch.cat} onChange={(e) => set(g, { cat: e.target.value })}
                    className={`min-h-11 max-w-56 rounded-full border px-3 text-sm font-semibold ${ch.cat && !quick.includes(ch.cat) ? 'border-brand text-brand' : 'border-line bg-card'}`}>
                    <option value="">Outra…</option>
                    <CategoryOptions categories={categories} kind={g.kind} />
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  {g.kind === 'expense' && (
                    <div role="radiogroup" aria-label={`Pessoal ou Casa: ${g.label}`} className="grid grid-cols-2 rounded-full bg-card2 p-1">
                      {([['personal', 'Pessoal'], ['household', 'Casa']] as const).map(([k, label]) => (
                        <button key={k} type="button" role="radio" aria-checked={ch.scope === k} onClick={() => set(g, { scope: k })}
                          className={`min-h-10 min-w-24 rounded-full px-3 text-sm font-semibold ${ch.scope === k ? 'bg-brand text-brand-ink shadow-sm' : 'text-muted'}`}>{label}</button>
                      ))}
                    </div>
                  )}
                  {own && g.key && (
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" className="size-5" checked={ch.always} onChange={(e) => set(g, { always: e.target.checked })} />
                      Lembrar para as próximas compras aqui
                    </label>
                  )}
                </div>
                {(wide || visible.length === 1) && (
                  <Button type="button" disabled={!ch.cat || busy} onClick={() => void save([g])}>Salvar {n === 1 ? 'o 1' : `os ${n}`}</Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {groups.length > shown && (
        <Button variant="secondary" type="button" onClick={() => setShown((x) => x + PAGE)}>Mostrar mais lojas ({groups.length - shown})</Button>
      )}
      {!wide && visible.length > 1 && (
        <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20">
          <Button type="button" className="w-full shadow-lg" disabled={readyCount === 0 || busy} onClick={() => void save(visible)}>
            {busy ? 'Salvando…' : `Salvar os ${readyCount}`}
          </Button>
        </div>
      )}
    </section>
  )
}
