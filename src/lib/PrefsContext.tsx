import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { applyFontScale, applyTheme, readPrefs, writePrefs, type Prefs } from './prefs'

interface PrefsValue {
  prefs: Prefs
  setPrefs: (patch: Partial<Prefs>) => void
}

const Ctx = createContext<PrefsValue | null>(null)

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, set] = useState<Prefs>(readPrefs)
  useEffect(() => {
    writePrefs(prefs)
    applyTheme(prefs.theme)
    applyFontScale(prefs.fontScale)
  }, [prefs])
  const setPrefs = useCallback((patch: Partial<Prefs>) => set((p) => ({ ...p, ...patch })), [])
  const value = useMemo(() => ({ prefs, setPrefs }), [prefs, setPrefs])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function usePrefs(): PrefsValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('usePrefs fora do PrefsProvider')
  return v
}
