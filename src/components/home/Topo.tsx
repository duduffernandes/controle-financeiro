import { useId, useRef } from 'react'
import { usePrefs } from '../../lib/PrefsContext'
import { Icon } from '../icons'
import { Button } from '../ui'

const meses = (n: number) => `${n} ${n === 1 ? 'mês' : 'meses'}`

/** "Comparar com: média de N meses": uma barra de 1 a 12 que vale para todas as médias do Início. Fica guardada no aparelho. */
export function MediaTopo() {
  const ref = useRef<HTMLDialogElement>(null)
  const { prefs, setPrefs } = usePrefs()
  const id = useId()
  const n = prefs.averageWindow
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()}
        className="flex min-h-11 shrink-0 flex-col items-start justify-center rounded-full px-3 text-left leading-tight transition hover:bg-card2 active:scale-[.97] sm:px-4">
        <span className="text-xs font-semibold text-muted">Comparar com</span>
        <span className="flex items-center gap-1 whitespace-nowrap text-sm font-bold text-ink"><span className="max-sm:sr-only">Média de </span>{meses(n)}<Icon name="chevronDown" size={14} /></span>
        <span className="sr-only"> (mudar os meses usados nas médias)</span>
      </button>
      <dialog ref={ref} aria-labelledby={`${id}-t`}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl bg-card p-5 text-ink shadow-xl backdrop:bg-[rgb(15_27_45/0.45)]">
        <h2 id={`${id}-t`} className="text-xl font-bold">Meses na média</h2>
        <p className="mt-1 text-sm text-muted">
          Todo número do Início é comparado com a média destes meses anteriores (só os que têm lançamentos), até o mesmo dia.
        </p>
        <label htmlFor={`${id}-r`} className="mt-4 block text-sm font-medium">Usar os últimos <strong className="num">{meses(n)}</strong></label>
        <input id={`${id}-r`} type="range" min={1} max={12} step={1} value={n}
          onChange={(e) => setPrefs({ averageWindow: Number(e.target.value) })}
          aria-valuetext={meses(n)} className="mt-2 h-11 w-full accent-[var(--color-brand)]" />
        <div className="flex justify-between text-xs text-muted" aria-hidden="true"><span>1 mês</span><span>12 meses</span></div>
        <div className="mt-4 flex justify-end"><Button type="button" onClick={() => ref.current?.close()}>Pronto</Button></div>
      </dialog>
    </>
  )
}
