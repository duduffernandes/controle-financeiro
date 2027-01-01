import { useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * Texto numa linha só que encolhe a letra para caber na largura (nunca "…", nunca passa da caixa).
 * Pedido do Eduardo (02/01/27): valor grande em caixa pequena diminui a letra. Vai até `min` do tamanho normal.
 */
export function Fit({ children, className = '', min = 0.5 }: { children: ReactNode; className?: string; min?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.fontSize = ''
      const need = el.scrollWidth
      const avail = el.clientWidth
      if (avail > 0 && need > avail + 0.5) {
        const base = parseFloat(getComputedStyle(el).fontSize)
        el.style.fontSize = `${Math.max(base * min, Math.floor((base * avail * 100) / need) / 100)}px`
      }
    }
    fit()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    ro?.observe(el)
    void document.fonts?.ready.then(fit)
    return () => ro?.disconnect()
  })
  return <span ref={ref} className={`block whitespace-nowrap ${className}`}>{children}</span>
}
