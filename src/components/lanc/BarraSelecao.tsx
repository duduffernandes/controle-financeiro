import type { Category } from '../../data/finance'
import { CategoryOptions } from '../CategorySelect'
import { Icon } from '../icons'
import { Money } from '../Money'

/**
 * Barra de "Selecionar vários": quantos e quanto, Mudar categoria, Marcar Casa / Pessoal, Já revisei, Terminar.
 * Computador: em cima da lista. Celular: presa embaixo, acima da barra de navegação.
 */
export function BarraSelecao({ count, total, categories, busy, wide, onCategory, onHouse, onPersonal, onReviewed, onClose }: {
  count: number; total: number; categories: Category[]; busy: boolean; wide: boolean
  onCategory: (id: string) => void; onHouse: () => void; onPersonal: () => void; onReviewed: () => void; onClose: () => void
}) {
  const btn = 'min-h-10 rounded-full bg-white/15 px-3 text-sm font-semibold hover:bg-white/25 disabled:opacity-60'
  return (
    <section aria-label="Ações dos selecionados"
      className={`z-30 flex flex-wrap items-center gap-2 rounded-2xl bg-[#101a33] p-2.5 text-white shadow-lg ${wide ? 'sticky top-2' : 'fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))]'}`}>
      <p aria-live="polite" className="px-1 text-sm font-bold">
        {count} {count === 1 ? 'selecionado' : 'selecionados'}{count > 0 && <> · <Money cents={total} signed /></>}
      </p>
      {!wide && (
        <button type="button" onClick={onClose} aria-label="Terminar seleção" className="ml-auto flex size-10 items-center justify-center rounded-full hover:bg-white/15">
          <Icon name="x" size={18} />
        </button>
      )}
      <div className={`flex flex-wrap items-center gap-2 ${wide ? '' : 'w-full'}`}>
        <select aria-label="Mudar categoria dos selecionados" defaultValue="" disabled={busy || count === 0}
          className={`${btn} max-w-44 appearance-none text-white [&>*]:text-ink`}
          onChange={(e) => { const id = e.target.value; e.target.value = ''; if (id) onCategory(id) }}>
          <option value="">Mudar categoria…</option>
          <CategoryOptions categories={categories} kind="expense" />
          <CategoryOptions categories={categories} kind="income" suffix=" (receita)" />
        </select>
        <button type="button" className={btn} disabled={busy || count === 0} onClick={onHouse}>Marcar Casa</button>
        <button type="button" className={btn} disabled={busy || count === 0} onClick={onPersonal}>Marcar Pessoal</button>
        <button type="button" className={btn} disabled={busy || count === 0} onClick={onReviewed}>Já revisei</button>
        {wide && <button type="button" onClick={onClose} className="min-h-10 px-2 text-sm font-semibold text-[#9cc0ff] underline-offset-2 hover:underline">Terminar seleção</button>}
      </div>
    </section>
  )
}
