import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

interface ToastData {
  id: number
  message: string
  actionLabel?: string
  onAction?: () => void
}

const Ctx = createContext<(t: Omit<ToastData, 'id'>) => void>(() => {})

/** Avisos rápidos com "Desfazer", em vez de pedir confirmação a toda hora. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastData | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const show = useCallback((t: Omit<ToastData, 'id'>) => {
    if (timer.current) clearTimeout(timer.current)
    setToast({ ...t, id: Date.now() })
    timer.current = setTimeout(() => setToast(null), 7000)
  }, [])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  return (
    <Ctx.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-6">
        {toast && (
          <div className="pointer-events-auto flex items-center gap-4 rounded-xl bg-ink px-4 py-3 text-sm text-paper shadow-lg">
            <span>{toast.message}</span>
            {toast.actionLabel && (
              <button type="button" className="min-h-11 font-semibold underline underline-offset-4"
                onClick={() => { toast.onAction?.(); setToast(null) }}>
                {toast.actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  )
}

export function useToast() {
  return useContext(Ctx)
}
