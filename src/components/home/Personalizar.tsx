import { useRef } from 'react'
import { useHomePrefs } from '../../data/homePrefs'
import { HOME_BLOCKS, HOME_SECTIONS, moveBlock } from '../../domain/homeSections'
import { Icon } from '../icons'
import { Button } from '../ui'

/** Botão e janela para escolher o que aparece no Início. A escolha segue o login. */
export function Personalizar() {
  const ref = useRef<HTMLDialogElement>(null)
  const { hidden, order, setHidden, setOrder, reset } = useHomePrefs()
  const label = (k: string) => HOME_BLOCKS.find((b) => b.key === k)?.label ?? k
  const toggle = (key: string) => setHidden(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key])
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} aria-label="Personalizar o Início"
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-4 text-sm font-semibold text-ink shadow-[var(--shadow-soft)] transition hover:bg-card2 active:scale-[.97]">
        <Icon name="sliders" size={18} /> Personalizar
      </button>
      <dialog ref={ref} aria-labelledby="personalizar-titulo"
        className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-3xl bg-card p-5 text-ink shadow-xl backdrop:bg-[rgb(15_27_45/0.45)]">
        <h2 id="personalizar-titulo" className="text-xl font-bold">Personalizar o Início</h2>
        <p className="mt-1 text-sm text-muted">
          Escolha o que aparece. Vale para o seu login, em qualquer aparelho. Avisos importantes e “Quem vê o quê” sempre aparecem.
        </p>
        <ul className="mt-4 flex flex-col divide-y divide-line">
          {HOME_SECTIONS.map((s) => {
            const on = !hidden.includes(s.key)
            return (
              <li key={s.key}>
                <label className="relative flex min-h-12 cursor-pointer items-center justify-between gap-3 py-1">
                  <span className="font-medium">{s.label}</span>
                  <input type="checkbox" role="switch" checked={on} onChange={() => toggle(s.key)}
                    className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                  <span aria-hidden="true"
                    className="relative h-7 w-12 shrink-0 rounded-full bg-neutral-bg ring-1 ring-line transition peer-checked:bg-brand peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-accent after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
                </label>
              </li>
            )
          })}
        </ul>
        <h3 className="mt-5 font-bold">Ordem</h3>
        <p className="text-sm text-muted">Use as setas para mudar a posição de cada bloco no Início.</p>
        <ol className="mt-2 flex flex-col divide-y divide-line">
          {order.map((k, i) => (
            <li key={k} className="flex min-h-12 items-center justify-between gap-2 py-1">
              <span className="font-medium"><span className="num mr-2 text-muted">{i + 1}.</span>{label(k)}</span>
              <span className="flex shrink-0 gap-1">
                <button type="button" aria-label={`Subir ${label(k)}`} disabled={i === 0} onClick={() => setOrder(moveBlock(order, k, -1))}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-card2 disabled:opacity-40"><Icon name="up" size={18} /></button>
                <button type="button" aria-label={`Descer ${label(k)}`} disabled={i === order.length - 1} onClick={() => setOrder(moveBlock(order, k, 1))}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-card2 disabled:opacity-40"><Icon name="down" size={18} /></button>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <Button type="button" variant="ghost" onClick={reset}>Restaurar padrão</Button>
          <Button type="button" onClick={() => ref.current?.close()}>Pronto</Button>
        </div>
      </dialog>
    </>
  )
}
