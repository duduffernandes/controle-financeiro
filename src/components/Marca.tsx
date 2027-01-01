import { useEffect, useId, useRef } from 'react'

/**
 * Marca do app: "gráfico que sobe" (3 barras 3D douradas + seta). Desenho próprio, sem nada externo.
 * `animated` (só no login): as barras sobem uma a uma e a seta se desenha; com "reduzir movimento" fica parada.
 * `small`: versão de topo/ícone pequeno (sem sombra no chão, seta mais grossa).
 */
const BARS = [{ x: 40, h: 56 }, { x: 80, h: 92 }, { x: 120, h: 128 }] as const
const BASE = 164

export function MarcaSvg({ size, small = false, animated = false }: { size: number; small?: boolean; animated?: boolean }) {
  const id = useId().replace(/:/g, '')
  const g = (n: string) => `${n}-${id}`
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" className={animated ? 'marca-anima shrink-0' : 'shrink-0'} aria-hidden="true">
      <defs>
        <linearGradient id={g('frente')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd27a" /><stop offset=".55" stopColor="#f2a535" /><stop offset="1" stopColor="#c46f12" /></linearGradient>
        <linearGradient id={g('lado')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c87518" /><stop offset="1" stopColor="#7a3d08" /></linearGradient>
        <linearGradient id={g('topo')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff6dc" /><stop offset="1" stopColor="#ffc65e" /></linearGradient>
        <linearGradient id={g('seta')} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#fff1c9" /><stop offset="1" stopColor="#ffffff" /></linearGradient>
        <filter id={g('sombra')} x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#000" floodOpacity=".4" /></filter>
      </defs>
      {!small && <ellipse cx="102" cy={BASE + 12} rx="72" ry="10" fill="#000" opacity=".28" />}
      <g filter={small ? undefined : `url(#${g('sombra')})`}>
        {BARS.map((b, i) => {
          const y = BASE - b.h
          return (
            <g key={b.x} className="marca-barra" style={{ animationDelay: `${i * 0.18}s` }}>
              {/* frente (esquerda), lado (direita) e topo */}
              <path d={`M${b.x} ${y + 9}l16 9v${b.h}l-16 -9z`} fill={`url(#${g('frente')})`} />
              <path d={`M${b.x + 16} ${y + 18}l16 -9v${b.h}l-16 9z`} fill={`url(#${g('lado')})`} />
              <path d={`M${b.x} ${y + 9}l16 -9l16 9l-16 9z`} fill={`url(#${g('topo')})`} />
              <path d={`M${b.x + 3} ${y + 14}v${b.h - 12}`} stroke="#fff" strokeOpacity=".45" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          )
        })}
        <path className="marca-seta" pathLength={1} d="M30 128C70 120 100 92 150 46" fill="none" stroke={`url(#${g('seta')})`}
          strokeWidth={small ? 13 : 10} strokeLinecap="round" />
        <path className="marca-ponta" d="M126 42L160 32L152 66Z" fill="#fff" stroke="#fff" strokeWidth={small ? 8 : 5} strokeLinejoin="round" />
      </g>
    </svg>
  )
}

/** Logo do topo do app: igual ao ícone do celular (quadrado escuro dourado), para a seta clara aparecer no tema claro. */
export function Marca({ size = 40 }: { size?: number }) {
  return (
    <span aria-hidden="true" className="marca-tile inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size, borderRadius: size * 0.24 }}>
      <MarcaSvg size={Math.round(size * 0.86)} small />
    </span>
  )
}

/** Símbolo grande do login: anima ao abrir, flutua e inclina um pouco seguindo o mouse. Decorativo. */
export function MarcaHero({ size }: { size: number }) {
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
    <div data-testid="marca-login" aria-hidden="true" className="marca-flutua relative mx-auto" style={{ width: size, height: size }}>
      <div ref={ref} className="h-full w-full transition-transform duration-300 ease-out"><MarcaSvg size={size} animated /></div>
    </div>
  )
}
