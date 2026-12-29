import { useRef, useState, type ReactNode } from 'react'
import { swipeOpen } from '../../lib/scrollUi'

export interface SwipeAction { label: string; srLabel: string; onClick: () => void; tone?: 'brand' | 'ok' }

const WIDTH = 72

/**
 * Linha de lançamento que, no toque, desliza para a esquerda e mostra ações rápidas ("Casa", "Já revisei").
 * As mesmas ações existem em "Selecionar vários" para teclado e leitor de tela; fechadas, as ações ficam inertes.
 */
export function SwipeRow({ actions, children }: { actions: SwipeAction[]; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [drag, setDrag] = useState<number | null>(null)
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const max = actions.length * WIDTH
  if (actions.length === 0) return <li className="flex items-center">{children}</li>

  const offset = drag !== null ? Math.max(-max, Math.min(0, (open ? -max : 0) + drag)) : open ? -max : 0
  return (
    <li className="relative overflow-hidden">
      <div className="absolute inset-y-0 right-0 flex" aria-hidden={!open} inert={!open}>
        {actions.map((a) => (
          <button key={a.label} type="button" aria-label={`${a.label}${a.srLabel}`} onClick={() => { setOpen(false); a.onClick() }}
            className={`flex h-full w-[72px] items-center justify-center text-sm font-bold ${a.tone === 'ok' ? 'bg-ok text-white dark:text-paper' : 'bg-brand text-brand-ink'}`}>
            {a.label}
          </button>
        ))}
      </div>
      <div className={`relative flex items-center bg-card [touch-action:pan-y] ${drag === null ? 'transition-transform duration-200' : ''}`}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={(e) => { if (e.pointerType !== 'mouse') start.current = { x: e.clientX, y: e.clientY, moved: false } }}
        onPointerMove={(e) => {
          const s = start.current
          if (!s) return
          const dx = e.clientX - s.x
          if (!s.moved && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - s.y)) s.moved = true
          if (s.moved) setDrag(dx)
        }}
        onPointerUp={(e) => {
          const s = start.current
          if (s?.moved) setOpen(swipeOpen(e.clientX - s.x, open))
          setDrag(null)
          if (!s?.moved) start.current = null
        }}
        onPointerCancel={() => { start.current = null; setDrag(null) }}
        onClickCapture={(e) => {
          // Depois de arrastar (ou com as ações abertas), o toque não abre o lançamento
          if (start.current?.moved || open) { e.preventDefault(); e.stopPropagation(); if (!start.current?.moved) setOpen(false) }
          start.current = null
        }}>
        {children}
      </div>
    </li>
  )
}
