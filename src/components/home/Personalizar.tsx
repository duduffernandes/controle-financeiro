import { useState } from 'react'
import { useHomePrefs } from '../../data/homePrefs'
import { HOME_BLOCKS, moveBlock, type HomeBlockKey } from '../../domain/homeSections'
import { Icon } from '../icons'
import { Sheet } from '../layout/Sheet'
import { Button } from '../ui'

/** Botão e janela para escolher a ordem e quais linhas aparecem no Início. A escolha segue o login. */
export function Personalizar() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Personalizar o Início"
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold text-ink transition hover:bg-card2 active:scale-[.97] sm:px-4">
        <Icon name="sliders" size={18} /> <span className="max-sm:hidden">Personalizar</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Personalizar o Início" side="center">
        <PersonalizarLista onDone={() => setOpen(false)} />
      </Sheet>
    </>
  )
}

/** Lista com setas (ordem) e chaves (mostrar/esconder) das linhas do Início. Usada na janela e em Ajustes › Perfil. */
export function PersonalizarLista({ onDone }: { onDone?: () => void }) {
  const { order, isVisible, setHidden, setOrder, reset } = useHomePrefs()
  const label = (k: string) => HOME_BLOCKS.find((b) => b.key === k)?.label ?? k
  // Grava só as linhas novas (as escolhas antigas, de antes do redesenho, são convertidas aqui)
  const toggle = (key: HomeBlockKey) => setHidden(HOME_BLOCKS.map((b) => b.key).filter((b) => (b === key ? isVisible(b) : !isVisible(b))))
  return (
    <>
        <p className="text-sm text-muted">Use as setas para mudar a ordem e a chave para mostrar ou esconder. Vale para o seu login. Alertas e “Quem vê o quê” sempre aparecem.</p>
      <ol className="mt-3 flex flex-col divide-y divide-line">
        {order.map((k, i) => (
          <li key={k} className="flex min-h-14 items-center justify-between gap-2 py-1">
            <span className="min-w-0 break-words font-medium"><span className="num mr-2 text-muted">{i + 1}.</span>{label(k)}</span>
            <span className="flex shrink-0 items-center gap-1">
              <button type="button" aria-label={`Subir ${label(k)}`} disabled={i === 0} onClick={() => setOrder(moveBlock(order, k, -1))}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-card2 disabled:opacity-40"><Icon name="up" size={18} /></button>
              <button type="button" aria-label={`Descer ${label(k)}`} disabled={i === order.length - 1} onClick={() => setOrder(moveBlock(order, k, 1))}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-card2 disabled:opacity-40"><Icon name="down" size={18} /></button>
              <label className="relative ml-1 flex h-11 w-14 cursor-pointer items-center justify-center">
                <input type="checkbox" role="switch" checked={isVisible(k)} onChange={() => toggle(k)} aria-label={`Mostrar ${label(k)}`} className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0" />
                <span aria-hidden="true" className="h-7 w-12 rounded-full bg-line transition peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand" />
                <span aria-hidden="true" className="absolute left-2 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
              </label>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        <Button type="button" variant="ghost" onClick={reset}>Restaurar padrão</Button>
        {onDone && <Button type="button" onClick={onDone}>Pronto</Button>}
      </div>
    </>
  )
}
