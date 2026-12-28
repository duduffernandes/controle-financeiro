import { useCategories, useCategoryRules, useDeleteRule } from '../data/finance'
import { labelOf } from '../domain/categoryTree'
import { useViewer } from '../data/viewer'
import { Button } from './ui'

/** Regras "fazer sempre assim para este estabelecimento", criadas na importação. */
export function RegrasCategoria() {
  const { meId } = useViewer()
  const rules = useCategoryRules(meId)
  const categories = useCategories()
  const del = useDeleteRule()
  const name = (id: string) => labelOf(categories.data ?? [], id)
  if ((rules.data ?? []).length === 0) {
    return <p className="text-sm text-muted">Nenhuma regra ainda. Ao importar, marque “Fazer sempre assim” para criar uma.</p>
  }
  return (
    <ul className="flex flex-col divide-y divide-line">
      {(rules.data ?? []).map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span>
            “<strong>{r.pattern}</strong>” → {name(r.category_id)}
            {r.scope === 'household' ? ' · Casa' : r.scope === 'personal' ? ' · Pessoal' : ''}
          </span>
          <Button variant="ghost" onClick={() => del.mutate(r.id)} disabled={del.isPending} aria-label={`Apagar regra ${r.pattern}`}>Apagar</Button>
        </li>
      ))}
    </ul>
  )
}
