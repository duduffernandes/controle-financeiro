import { useState, type ReactNode } from 'react'
import type { Category } from '../data/finance'
import { buildTree, groupIdOf } from '../domain/categoryTree'
import { CategoryDot } from './CategoryIcon'

/** Opções de um <select> de categoria: um <optgroup> por grupo; o grupo também pode ser escolhido. */
export function CategoryOptions({ categories, kind, keep, suffix = '' }: {
  categories: readonly Category[]; kind: 'expense' | 'income'; keep?: string | null; suffix?: string
}) {
  const visible = categories.filter((c) => c.kind === kind && (!c.archived || c.id === keep))
  return (
    <>
      {buildTree(visible).map((g) => g.children.length === 0
        ? <option key={g.id} value={g.id}>{g.name}{suffix}</option>
        : (
          <optgroup key={g.id} label={g.name}>
            <option value={g.id}>{g.name} (geral){suffix}</option>
            {g.children.map((c) => <option key={c.id} value={c.id}>{g.name} › {c.name}{suffix}</option>)}
          </optgroup>
        ))}
    </>
  )
}

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick}
      className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border py-1 pl-1.5 pr-4 text-sm font-medium transition active:scale-[.97] ${selected ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-ink'}`}>
      {children}
    </button>
  )
}

/** Escolha de categoria em dois passos: o grupo e, se quiser, a subcategoria. */
export function CategoryPicker({ categories, kind, value, onChange }: {
  categories: readonly Category[]; kind: 'expense' | 'income'; value: string | null; onChange: (id: string | null) => void
}) {
  const visible = categories.filter((c) => c.kind === kind && (!c.archived || c.id === value))
  const tree = buildTree(visible)
  const [openChoice, setOpen] = useState<string | null | undefined>(undefined)
  const open = openChoice !== undefined ? openChoice : groupIdOf(visible, value)
  const group = tree.find((g) => g.id === open)
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Categoria</legend>
      <div className="flex flex-wrap gap-2">
        {tree.map((g) => {
          const inGroup = groupIdOf(visible, value) === g.id
          return (
            <Chip key={g.id} selected={inGroup} onClick={() => {
              if (inGroup && open === g.id) { onChange(null); setOpen(null) } else { onChange(g.id); setOpen(g.id) }
            }}>
              <CategoryDot icon={g.icon} color={g.color} size={32} />{g.name}
            </Chip>
          )
        })}
      </div>
      {group && group.children.length > 0 && (
        <div className="mt-3 rounded-2xl bg-card2 p-3">
          <p className="mb-2 text-sm text-muted">Em {group.name} (opcional):</p>
          <div className="flex flex-wrap gap-2">
            {group.children.map((c) => (
              <button key={c.id} type="button" aria-pressed={value === c.id}
                onClick={() => onChange(value === c.id ? group.id : c.id)}
                className={`min-h-11 rounded-full border px-4 text-sm transition active:scale-[.97] ${value === c.id ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card text-ink'}`}>
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </fieldset>
  )
}
