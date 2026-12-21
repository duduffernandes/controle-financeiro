import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { authErrorMessage } from '../lib/authErrors'
import { useAuth } from '../auth/AuthProvider'
import { AuthShell } from '../components/AuthShell'
import { Button, Field } from '../components/ui'

export function VerificarCodigo() {
  const { refresh, signOut } = useAuth()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { data: factors, error: e1 } = await supabase.auth.mfa.listFactors()
    const factor = factors?.totp.find((f) => f.status === 'verified')
    if (e1 || !factor) {
      setBusy(false)
      return setError('Não encontramos seu app autenticador. Fale com o administrador.')
    }
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() })
    setBusy(false)
    if (error) return setError(authErrorMessage(error))
    await refresh()
  }

  return (
    <AuthShell title="Código de verificação" subtitle="Abra seu app autenticador e digite o código de 6 dígitos.">
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Código" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6}
          required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} error={error} />
        <Button type="submit" disabled={busy || code.length !== 6}>{busy ? 'Verificando…' : 'Confirmar'}</Button>
      </form>
      <Button variant="ghost" onClick={() => void signOut()}>Sair</Button>
    </AuthShell>
  )
}
