import { useEffect, useRef } from 'react'
import leao from '../assets/leao-3d.svg'

/**
 * Leão 3D da tela de login (SVG próprio, sem nada externo). Flutua devagar e inclina um pouco seguindo o
 * mouse; com "reduzir movimento" fica parado. Decorativo: o leitor de tela ignora.
 */
export function LionHero({ size }: { size: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const el = ref.current
    let frame = 0
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const x = e.clientX / window.innerWidth - 0.5
        const y = e.clientY / window.innerHeight - 0.5
        if (el) el.style.transform = `perspective(600px) rotateY(${x * 14}deg) rotateX(${-y * 10}deg)`
      })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(frame) }
  }, [])
  return (
    <div data-testid="leao-login" aria-hidden="true" className="leao-flutua relative mx-auto" style={{ width: size, height: size }}>
      <div ref={ref} className="h-full w-full transition-transform duration-300 ease-out">
        <img src={leao} alt="" width={size} height={size} className="h-full w-full drop-shadow-[0_30px_30px_rgb(0_0_0/0.5)]" />
      </div>
    </div>
  )
}
