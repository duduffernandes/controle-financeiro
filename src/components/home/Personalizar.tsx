import { useRef } from 'react'
import { useHomePrefs } from '../../data/homePrefs'
import { HOME_SECTIONS } from '../../domain/homeSections'
import { Icon } from '../icons'
import { Button } from '../ui'

/** Botão e janela para escolher o que aparece no Início. A escolha segue o login. */
export function Personalizar() {
  const ref = useRef<HTMLDialogElement>(null)
  const { hidden, setHidden } = useHomePrefs()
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
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <Button type="button" variant="ghost" onClick={() => setHidden([])}>Restaurar padrão</Button>
          <Button type="button" onClick={() => ref.current?.close()}>Pronto</Button>
        </div>
      </dialog>
    </>
  )
}
