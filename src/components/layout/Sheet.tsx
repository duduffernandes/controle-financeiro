import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Icon } from '../icons'

/**
 * Painel que abre sobre a tela. Computador: ao lado direito (`side="right"`) ou no centro.
 * Celular: sempre sobe de baixo. Usa <dialog> nativo: foco preso, Esc fecha e o foco volta a quem abriu.
 */
export function Sheet({ open, onClose, title, children, side = 'right' }: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  side?: 'right' | 'center'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  /** Quem abriu: o foco volta para ele ao fechar (o navegador nem sempre devolve sozinho) */
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      d.showModal()
    }
    if (!open && d.open) d.close()
    if (!open && opener.current) {
      const el = opener.current
      opener.current = null
      if (el.isConnected) el.focus()
    }
  }, [open])
  const pos = side === 'right'
    ? 'md:m-0 md:ml-auto md:h-dvh md:max-h-dvh md:w-[28rem] md:rounded-none md:rounded-l-3xl'
    : 'md:m-auto md:w-[min(40rem,calc(100vw-4rem))] md:rounded-3xl'
  return (
    <dialog ref={ref} aria-labelledby={`${id}-t`} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className={`mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-ink shadow-xl backdrop:bg-ink/45 ${pos}`}>
      {open && (
        <>
          <div aria-hidden="true" className="mx-auto -mt-2 mb-3 h-1.5 w-11 rounded-full bg-line md:hidden" />
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id={`${id}-t`} className="text-lg font-bold">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Fechar"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card2 hover:brightness-95"><Icon name="x" size={20} /></button>
          </div>
          {children}
        </>
      )}
    </dialog>
  )
}
