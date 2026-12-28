import { useCategories } from '../data/finance'
import { ICON_NAMES, Icon, type IconName } from './icons'

/** Bolinha colorida com o ícone do grupo da categoria. Decorativa: o nome vem ao lado, em texto. */
export function CategoryIcon({ categoryId, size = 40 }: { categoryId: string | null; size?: number }) {
  const categories = useCategories()
  const c = categories.data?.find((x) => x.id === categoryId)
  const g = c?.parent_id ? categories.data?.find((x) => x.id === c.parent_id) ?? c : c
  return <CategoryDot icon={g?.icon ?? 'dots'} color={g?.color ?? 'slate'} size={size} />
}

export function CategoryDot({ icon, color, size = 40 }: { icon: string; color: string; size?: number }) {
  const name: IconName = (ICON_NAMES as string[]).includes(icon) ? (icon as IconName) : 'dots'
  return (
    <span aria-hidden="true" data-color={color} className="inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--dot-bg)] text-[var(--dot-fg)]"
      style={{ width: size, height: size }}>
      <Icon name={name} size={Math.round(size * 0.5)} />
    </span>
  )
}
