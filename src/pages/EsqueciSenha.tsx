import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { appBaseUrl, supabase } from '../lib/supabase'
import { authErrorMessage } from '../lib/authErrors'
import { AuthShell } from '../components/AuthShell'
import { Button, Field, Notice } from '../components/ui'

export function EsqueciSenha() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: appBaseUrl() })
    setBusy(false)
    if (error && error.status === 429) setError(authErrorMessage(error))
    else setSent(true) // Mesma resposta exista ou não o e-mail.
  }

  return (
    <AuthShell title="Recuperar senha" subtitle="Enviaremos um link para criar uma nova senha.">
      {sent ? (
        <Notice tone="ok">
          Se este e-mail estiver cadastrado, o link chegará em instantes. Abra-o <strong>neste mesmo
          aparelho e navegador</strong>. Confira também a caixa de spam.
        </Notice>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <Field label="E-mail" type="email" autoComplete="username" inputMode="email" required
            value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
          <Button type="submit" disabled={busy || !email}>{busy ? 'Enviando…' : 'Enviar link'}</Button>
        </form>
      )}
      <Link to="/entrar" className="text-sm underline underline-offset-4">Voltar para entrar</Link>
    </AuthShell>
  )
}
