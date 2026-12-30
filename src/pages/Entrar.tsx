import { useId, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { authErrorMessage } from '../lib/authErrors'
import { AuthShell } from '../components/AuthShell'
import { Button, Field } from '../components/ui'
import { Icon } from '../components/icons'

export function Entrar() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const id = useId()

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError(authErrorMessage(error))
  }

  return (
    <AuthShell title="Entrar" subtitle="Que bom ver vocês de novo.">
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="E-mail" type="email" autoComplete="username" inputMode="email" required
          value={email} onChange={(e) => setEmail(e.target.value)} />
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-senha`} className="text-sm font-medium">Senha</label>
          <div className="relative">
            <input id={`${id}-senha`} type={show ? 'text' : 'password'} autoComplete="current-password" required
              aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined}
              value={password} onChange={(e) => setPassword(e.target.value)}
              className="min-h-11 w-full rounded-xl border px-3 pr-28 text-base" />
            <button type="button" aria-pressed={show} aria-label={show ? 'Esconder' : 'Mostrar'} aria-controls={`${id}-senha`}
              onClick={() => setShow((v) => !v)}
              className="absolute inset-y-0 right-1 my-auto flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold">
              <Icon name={show ? 'eyeOff' : 'eye'} size={18} />{show ? 'esconder' : 'mostrar'}
            </button>
          </div>
          {error && <p id={`${id}-err`} role="alert" className="text-sm">{error}</p>}
        </div>
        <Button type="submit" disabled={busy || !email || !password}>
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
      </form>
    </AuthShell>
  )
}
