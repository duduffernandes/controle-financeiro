import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { authErrorMessage } from '../lib/authErrors'
import { useAuth } from '../auth/AuthProvider'
import { AuthShell } from '../components/AuthShell'
import { Button, Field } from '../components/ui'

export function NovaSenha() {
  const { finishRecovery } = useAuth()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (password !== confirm) return setError('As senhas não são iguais.')
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) return setError(authErrorMessage(error))
    finishRecovery()
    window.location.hash = '#/'
  }

  return (
    <AuthShell title="Criar nova senha" subtitle="Mínimo de 12 caracteres, com maiúsculas, minúsculas e números.">
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Nova senha" type="password" autoComplete="new-password" minLength={12} required
          value={password} onChange={(e) => setPassword(e.target.value)} />
        <Field label="Repita a nova senha" type="password" autoComplete="new-password" required
          value={confirm} onChange={(e) => setConfirm(e.target.value)} error={error} />
        <Button type="submit" disabled={busy || !password || !confirm}>
          {busy ? 'Salvando…' : 'Salvar nova senha'}
        </Button>
      </form>
    </AuthShell>
  )
}
