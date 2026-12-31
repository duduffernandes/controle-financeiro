import { useEffect, useRef, useState, type ReactNode } from 'react'
import { activeSlide } from '../lib/scrollUi'
import { Icon } from './icons'

export interface Slide { key: string; name: string; node: ReactNode }

/**
 * Painel deslizante: cada caixa ocupa a largura toda no celular (a próxima só aparece ao deslizar);
 * no computador, duas por vez com setas. Os nomes embaixo mostram onde você está e levam direto ao slide.
 */
export function Carrossel({ label, slides, cols = 2, inner = false }: {
  label: string; slides: Slide[]
  /** No computador grande (≥ 1024 px) */
  cols?: 2 | 3
  /** Dentro de uma seção que já tem título: vira um grupo, não outra região */
  inner?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const n = slides.length
  const [height, setHeight] = useState<number | null>(null)
  const perView = () => (cols === 3 && window.matchMedia('(min-width: 1024px)').matches ? 3 : window.matchMedia('(min-width: 768px)').matches ? 2 : 1)
  // A altura do painel acompanha o slide que está na tela (no computador, o mais alto dos dois visíveis)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const shown = Array.from({ length: perView() }, (_, k) => el.children[active + k]).filter((c): c is HTMLElement => c instanceof HTMLElement)
      // Com mais de uma por vez, as caixas ficam lado a lado com a mesma altura (a mais alta manda)
      if (perView() > 1) { setHeight(null); return }
      setHeight(shown.length ? Math.max(...shown.map((c) => c.offsetHeight)) + 10 : null) // +10: a sombra do cartão não é cortada
    }
    measure()
    const ro = new ResizeObserver(measure)
    for (const c of el.children) ro.observe(c)
    return () => ro.disconnect()
  }, [active, n]) // eslint-disable-line react-hooks/exhaustive-deps
  if (n === 0) return null

  const step = () => {
    const el = ref.current
    const [a, b] = [el?.children[0] as HTMLElement | undefined, el?.children[1] as HTMLElement | undefined]
    if (!a) return 0
    return b ? b.offsetLeft - a.offsetLeft : a.offsetWidth
  }
  const onScroll = () => {
    const el = ref.current
    if (el) setActive(Math.min(lastStop(), activeSlide(el.scrollLeft, step(), n)))
  }
  // No computador cabem dois (ou três): o último ponto de parada mostra os últimos lado a lado
  const lastStop = () => Math.max(0, n - perView())
  const go = (i: number) => {
    const el = ref.current
    const to = Math.max(0, Math.min(lastStop(), i))
    const target = el?.children[to] as HTMLElement | undefined
    if (!el || !target) return
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: target.offsetLeft, behavior: smooth ? 'smooth' : 'auto' })
    setActive(to)
  }
  // Com tudo cabendo na tela, não há para onde deslizar
  const controls = n > 1 ? (n > 2 ? (cols === 3 && n === 3 ? 'lg:hidden' : '') : 'md:hidden') : 'hidden'

  return (
    <section aria-label={label} aria-roledescription="carrossel" role={inner ? 'group' : undefined} className="flex min-w-0 flex-col gap-4">
      <div ref={ref} onScroll={onScroll} style={height !== null ? { height } : undefined}
        className="relative flex snap-x overflow-y-hidden snap-mandatory items-start gap-3 overflow-x-auto md:items-stretch md:pb-2.5 overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {slides.map((s, i) => (
          <div key={s.key} role="group" aria-roledescription="slide" aria-label={`${i + 1} de ${n}: ${s.name}`}
            className={`flex w-full min-w-0 shrink-0 snap-start flex-col md:w-[calc(50%-0.375rem)] ${cols === 3 ? 'lg:w-[calc((100%-1.5rem)/3)]' : ''}`}>
            {s.node}
          </div>
        ))}
      </div>
      <div className={`flex items-center justify-center gap-1 ${controls}`}>
        <button type="button" onClick={() => go(active - 1)} disabled={active === 0} aria-label={`Anterior em ${label}`}
          className="hidden h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-card disabled:opacity-40 md:flex">
          <Icon name="chevronLeft" size={20} />
        </button>
        <div role="group" aria-label={`Ir para um item de ${label}`} className="flex flex-wrap justify-center gap-x-0.5">
          {slides.map((s, i) => {
            // No computador, os slides na tela ficam destacados
            const on = i >= active && i < active + perView()
            return (
              <button key={s.key} type="button" aria-current={on ? 'true' : undefined} onClick={() => go(i)}
                className="flex min-h-11 items-center gap-1 rounded-full px-1.5 text-xs font-semibold text-muted">
                <span aria-hidden="true" className={`h-2 rounded-full ${on ? 'w-5 bg-brand' : 'w-2 bg-line'}`} />
                <span className={on ? 'text-ink' : ''}>{s.name}</span>
              </button>
            )
          })}
        </div>
        <button type="button" onClick={() => go(active + 1)} disabled={active >= lastStop()} aria-label={`Próximo em ${label}`}
          className="hidden h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-card disabled:opacity-40 md:flex">
          <Icon name="chevronRight" size={20} />
        </button>
      </div>
    </section>
  )
}
