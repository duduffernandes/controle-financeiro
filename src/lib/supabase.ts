import { createClient } from '@supabase/supabase-js'
import { env } from './env'

export const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  db: { schema: 'financas' },
  auth: {
    // PKCE devolve "?code=" na URL, o que não conflita com as rotas em "#/".
    flowType: 'pkce',
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
    // Chave nova: descarta o login salvo do projeto Supabase antigo.
    storageKey: 'cf-auth-pessoal',
  },
})

/** URL base do app publicado (usada nos e-mails de recuperação). */
export function appBaseUrl(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}`
}
