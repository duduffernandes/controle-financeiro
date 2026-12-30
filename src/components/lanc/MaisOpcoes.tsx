import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../icons'

/** Botão "…" dos Lançamentos: importar extrato, filtros e selecionar vários. Esc ou tocar fora fecha. */
export function MaisOpcoes({ filtros, importar, selecionar }: {
  filtros: { open: boolean; count: number; toggle: () => void } | null
  importar: boolean
  selecionar: { on: boolean; toggle: () => void } | null
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const btn = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown) }
  }, [open])
  if (!filtros && !importar && !selecionar) return null
  const item = 'flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 text-left font-semibold text-ink hover:bg-card2'
  const count = filtros?.count ?? 0
  const pick = (fn: () => void) => () => { setOpen(false); fn() }
  return (
    <div ref={box} className="relative shrink-0">
      <button ref={btn} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}
        className="relative flex h-11 w-11 items-center justify-center rounded-full bg-card text-ink shadow-sm">
        <Icon name="dots" size={20} />
        <span className="sr-only">Mais opções{count > 0 ? ` (${count} ${count === 1 ? 'filtro ativo' : 'filtros ativos'})` : ''}</span>
        {count > 0 && <span aria-hidden="true" className="num absolute -right-1 -top-1 rounded-full bg-brand px-1.5 text-xs font-bold text-brand-ink">{count}</span>}
      </button>
      {open && (
        <ul id={id} className="absolute right-0 top-full z-30 mt-2 flex w-60 flex-col gap-1 rounded-3xl bg-card p-2 shadow-[0_10px_30px_rgb(15_27_45/0.22)]">
          {importar && <li><Link to="/importar" className={item}><Icon name="upload" size={20} className="text-brand" />Importar arquivo</Link></li>}
          {filtros && (
            <li>
              <button type="button" aria-expanded={filtros.open} aria-controls="filtros-lanc" onClick={pick(filtros.toggle)} className={item}>
                <Icon name="sliders" size={20} className="text-brand" />{filtros.open ? 'Esconder filtros' : 'Filtros'}{count > 0 ? ` (${count})` : ''}
              </button>
            </li>
          )}
          {selecionar && (
            <li>
              <button type="button" aria-pressed={selecionar.on} onClick={pick(selecionar.toggle)} className={item}>
                <Icon name="check" size={20} className="text-brand" />{selecionar.on ? 'Terminar seleção' : 'Selecionar vários'}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
