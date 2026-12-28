import { useMemo, useState } from 'react'
import { CategoryOptions } from '../CategorySelect'
import { Money } from '../Money'
import { Button, Notice } from '../ui'
import { useToast } from '../Toast'
import { toTx, useBulkUpdate, useCategoryRules, useSaveRule, type Category, type TxRow } from '../../data/finance'
import { groupForReview, type ReviewGroup } from '../../domain/reviewGroups'
import { suggestFromHistory } from '../../domain/suggest'
import { applyRules } from '../../import/classify'
import { autoCategory } from '../../import/autoCategory'

const PAGE = 20

/** "A revisar" agrupado por estabelecimento: escolhe a categoria uma vez e aplica ao grupo todo. */
export function RevisarLote({ rows, history, categories, ownerId, own }: {
  rows: TxRow[]
  /** Todos os lançamentos da pessoa (o que ela já escolheu antes vira sugestão) */
  history: TxRow[]
  categories: Category[]
  ownerId: string
  /** Vendo os próprios dados: aí dá para criar a regra "fazer sempre assim" */
  own: boolean
}) {
  const rules = useCategoryRules(ownerId)
  const [shown, setShown] = useState(PAGE)
  const groups = useMemo(() => {
    const done = history.filter((t) => !t.needs_review && t.category_id !== null).map(toTx)
    const ruleList = (rules.data ?? []).map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope }))
    // Ordem: regra "fazer sempre assim" > o que a pessoa já escolheu antes > palavra comum
    return groupForReview(rows.map((r) => ({ id: r.id, description: r.description, kind: r.kind, amountCents: r.amount_cents })), (d, kind) =>
      applyRules(d, ruleList)?.categoryId ?? suggestFromHistory(done, d, kind).categoryId ?? autoCategory(d, categories, kind))
  }, [rows, history, categories, rules.data])

  if (groups.length === 0) return <Notice tone="ok">Nada para revisar agrupado. Use “Ver um a um” para os demais.</Notice>
  return (
    <section aria-labelledby="lote-titulo" className="flex flex-col gap-3">
      <h2 id="lote-titulo" className="text-lg font-bold">Agrupados por estabelecimento</h2>
      <p className="text-sm text-muted">Escolha a categoria uma vez e aplique a todos do grupo. A sugestão já vem marcada quando o app reconhece.</p>
      <ul className="flex flex-col gap-3">
        {groups.slice(0, shown).map((g) => <GroupRow key={`${g.kind}|${g.key}`} group={g} categories={categories} own={own} />)}
      </ul>
      {groups.length > shown && (
        <Button variant="secondary" type="button" onClick={() => setShown((n) => n + PAGE)}>Mostrar mais grupos ({groups.length - shown})</Button>
      )}
    </section>
  )
}

function GroupRow({ group, categories, own }: { group: ReviewGroup; categories: Category[]; own: boolean }) {
  const bulk = useBulkUpdate()
  const saveRule = useSaveRule()
  const toast = useToast()
  const [cat, setCat] = useState(group.suggestion ?? '')
  const [always, setAlways] = useState(true)
  const n = group.ids.length
  const selectId = `lote-${group.kind}-${group.key}`

  async function apply() {
    if (!cat) return
    try {
      await bulk.mutateAsync({ ids: group.ids, patch: { category_id: cat, needs_review: false } })
      if (own && always && group.key) await saveRule.mutateAsync({ pattern: group.key, category_id: cat, scope: null })
      toast({ message: `Categoria aplicada a ${n} ${n === 1 ? 'lançamento' : 'lançamentos'}.` })
    } catch {
      toast({ message: 'Não foi possível aplicar. Tente de novo.' })
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{group.label}</p>
          <p className="text-sm text-muted">{n} {n === 1 ? 'lançamento' : 'lançamentos'}{group.kind === 'income' ? ' · receita' : ''}</p>
        </div>
        <Money cents={group.total} className="shrink-0 font-semibold" />
      </div>
      <label className="flex flex-col gap-1" htmlFor={selectId}>
        <span className="text-sm font-medium">Categoria{group.suggestion && cat === group.suggestion ? ' (sugerida)' : ''}</span>
        <select id={selectId} value={cat} onChange={(e) => setCat(e.target.value)} className="min-h-11 rounded-xl border border-line bg-card px-3">
          <option value="">Escolha…</option>
          <CategoryOptions categories={categories} kind={group.kind} />
        </select>
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {own && group.key ? (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5" checked={always} onChange={(e) => setAlways(e.target.checked)} />
            Fazer sempre assim nas próximas importações
          </label>
        ) : <span />}
        <Button type="button" disabled={!cat || bulk.isPending} onClick={() => void apply()}>Aplicar a {n}</Button>
      </div>
    </li>
  )
}
