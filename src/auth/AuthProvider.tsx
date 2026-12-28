import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { clearLocalData } from '../lib/clearLocalData'
import { disablePush } from '../data/push'

export type AuthStatus =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'recovery'; session: Session }
  | { kind: 'needsMfa'; session: Session }
  | { kind: 'ready'; session: Session; aal: 'aal1' | 'aal2'; hasMfa: boolean }

interface AuthContextValue {
  status: AuthStatus
  refresh: () => Promise<void>
  signOut: () => Promise<void>
  finishRecovery: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function resolve(session: Session | null): Promise<AuthStatus> {
  if (!session) return { kind: 'signedOut' }
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (error || !data) return { kind: 'ready', session, aal: 'aal1', hasMfa: false }
  if (data.nextLevel === 'aal2' && data.currentLevel !== 'aal2') return { kind: 'needsMfa', session }
  return {
    kind: 'ready',
    session,
    aal: data.currentLevel === 'aal2' ? 'aal2' : 'aal1',
    hasMfa: data.nextLevel === 'aal2',
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>({ kind: 'loading' })
  const [recovering, setRecovering] = useState(false)
  const queryClient = useQueryClient()

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    setStatus(await resolve(data.session))
  }, [])

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // Não chamar o Supabase dentro do callback (evita travas); agenda para depois.
      setTimeout(() => {
        if (event === 'PASSWORD_RECOVERY' && session) {
          setRecovering(true)
          setStatus({ kind: 'recovery', session })
          return
        }
        if (event === 'SIGNED_OUT') queryClient.clear()
        void resolve(session).then(setStatus)
      }, 0)
      // Remove "?code=..." da barra de endereço depois do retorno do e-mail.
      if (window.location.search.includes('code=')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.hash)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [queryClient])

  const signOut = useCallback(async () => {
    // Quem sair não continua recebendo lembretes neste aparelho
    await disablePush().catch(() => undefined)
    await supabase.auth.signOut({ scope: 'local' })
    queryClient.clear()
    await clearLocalData()
    setStatus({ kind: 'signedOut' })
    window.location.hash = '#/entrar'
  }, [queryClient])

  const finishRecovery = useCallback(() => {
    setRecovering(false)
    void refresh()
  }, [refresh])

  const value = useMemo<AuthContextValue>(
    () => ({
      status: recovering && status.kind !== 'signedOut' && status.kind !== 'loading'
        ? { kind: 'recovery', session: status.session }
        : status,
      refresh,
      signOut,
      finishRecovery,
    }),
    [status, recovering, refresh, signOut, finishRecovery],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth fora do AuthProvider')
  return ctx
}
