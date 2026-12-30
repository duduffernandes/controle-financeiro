import type { ReactNode } from 'react'

/** Conteúdo + coluna da direita no computador (≥ 1024 px). No celular a coluna vem antes, em cima (ou depois, com `sideAfter`). */
export function TwoCol({ main, side, sideLabel, sideAfter = false }: { main: ReactNode; side: ReactNode; sideLabel?: string; sideAfter?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5">
      <aside aria-label={sideLabel} className={`flex min-w-0 flex-col gap-4 lg:sticky lg:top-6 lg:order-2${sideAfter ? ' order-2' : ''}`}>{side}</aside>
      <div className={`flex min-w-0 flex-col gap-4 lg:order-1${sideAfter ? ' order-1' : ''}`}>{main}</div>
    </div>
  )
}
