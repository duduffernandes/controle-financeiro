import { createContext, useContext, useEffect } from 'react'

/** Uma tela pode esconder a barra de baixo do celular enquanto mostra a própria barra fixa (ex.: Conferir da importação). */
export const HideNavContext = createContext<(hide: boolean) => void>(() => undefined)

export function useHideMobileNav(active: boolean) {
  const set = useContext(HideNavContext)
  useEffect(() => {
    if (!active) return
    set(true)
    return () => set(false)
  }, [active, set])
}
