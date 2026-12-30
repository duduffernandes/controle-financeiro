import { useState, type FormEvent } from 'react'
import { RegrasCategoria } from '../components/RegrasCategoria'
import { SeusDados } from '../components/SeusDados'
import { LembretesAparelho } from '../components/LembretesAparelho'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { grantFor, useHousehold, useSetGrant, useUpdateMyName, type Grant, type Person } from '../data/household'
import { supabase } from '../lib/supabase'
import { authErrorMessage } from '../lib/authErrors'
import { FONT_SCALES, type Theme } from '../lib/prefs'
import { useHomePrefs } from '../data/homePrefs'
import { usePrefs } from '../lib/PrefsContext'
import { CategoriasAjustes } from '../components/CategoriasAjustes'
import { Button, Field, Notice, Section } from '../components/ui'

export function Ajustes() {
  const { status, signOut } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : ''
  const aal2 = status.kind === 'ready' && status.aal === 'aal2'
  const { data } = useHousehold()
  const me = data?.people.find((p) => p.id === meId)

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Ajustes</h1>
      {me && <Perfil me={me} />}
      <Section title="Regras de importação" id="regras">
        <RegrasCategoria />
      </Section>

      <Section title="Contas e cartões" id="contas-link">
        <Link to="/contas" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-5 font-semibold shadow-sm">
          Gerenciar contas e cartões
        </Link>
      </Section>
      {data && <CategoriasAjustes householdId={data.household.id} />}
      <DoisFatores isAdmin={me?.role === 'admin'} />
      {me?.role === 'admin' && data && <Permissoes people={data.people} grants={data.grants} aal2={aal2} />}
      <Aparencia />
      {meId && <SeusDados meId={meId} />}
      <Instalar />
      <LembretesAparelho />
      <Section title="Ajuda" id="ajuda">
        <a href="https://github.com/duduffernandes/controle-financeiro/blob/main/docs/GUIA.md" target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-5 font-semibold shadow-sm">
          Abrir o guia de uso<span className="sr-only"> (abre em nova aba)</span>
        </a>
      </Section>
      <Section title="Sair" id="sair">
        <p className="mb-3 text-sm text-muted">Sair apaga a sessão e os dados guardados neste aparelho.</p>
        <Button variant="secondary" onClick={() => void signOut()}>Sair deste aparelho</Button>
      </Section>
    </div>
  )
}

function Perfil({ me }: { me: Person }) {
  const [name, setName] = useState(me.name)
  const update = useUpdateMyName()
  function onSubmit(e: FormEvent) {
    e.preventDefault()
    update.mutate({ userId: me.id, name: name.trim() })
  }
  return (
    <Section title="Seu nome" id="perfil">
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="grow">
          <Field label="Como você aparece para a casa" value={name} maxLength={40}
            onChange={(e) => setName(e.target.value)} error={update.isError ? 'Não foi possível salvar.' : null} />
        </div>
        <Button type="submit" variant="secondary" disabled={update.isPending || !name.trim() || name.trim() === me.name}>
          Salvar
        </Button>
      </form>
      {update.isSuccess && <p role="status" className="mt-2 text-sm text-ok">Nome salvo.</p>}
    </Section>
  )
}

type Enroll = { factorId: string; qr: string; secret: string }

function DoisFatores({ isAdmin }: { isAdmin: boolean }) {
  const { status, refresh } = useAuth()
  const hasMfa = status.kind === 'ready' && status.hasMfa
  const [enroll, setEnroll] = useState<Enroll | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function start() {
    setError(null)
    // Remove tentativas anteriores não concluídas.
    const { data: list } = await supabase.auth.mfa.listFactors()
    for (const f of list?.all ?? []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'App autenticador' })
    if (error || !data) return setError(authErrorMessage(error))
    setEnroll({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
  }

  async function confirm(e: FormEvent) {
    e.preventDefault()
    if (!enroll) return
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enroll.factorId, code })
    if (error) return setError(authErrorMessage(error))
    setEnroll(null)
    setCode('')
    await refresh()
  }

  return (
    <Section title="Verificação em duas etapas" id="mfa">
      {hasMfa ? (
        <Notice tone="ok">Ativada. Ao entrar, será pedido o código do seu app autenticador.</Notice>
      ) : enroll ? (
        <form onSubmit={confirm} className="flex flex-col gap-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Instale um app autenticador (Google Authenticator, Microsoft Authenticator ou similar).</li>
            <li>No app, adicione uma conta lendo o QR code abaixo.</li>
            <li>Digite o código de 6 dígitos que aparecer.</li>
          </ol>
          <img src={enroll.qr} alt="QR code para o app autenticador" width={180} height={180}
            className="rounded-lg bg-white p-2" />
          <p className="text-sm text-muted">
            Sem câmera? Digite esta chave no app: <code className="num break-all text-ink">{enroll.secret}</code>
          </p>
          <Field label="Código de 6 dígitos" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} error={error} />
          <div className="flex gap-2">
            <Button type="submit" disabled={code.length !== 6}>Ativar</Button>
            <Button type="button" variant="ghost" onClick={() => setEnroll(null)}>Cancelar</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            Protege sua conta mesmo se alguém descobrir sua senha.
            {isAdmin && ' Obrigatória para você ver os dados pessoais dos outros membros e mudar permissões.'}
          </p>
          {error && <Notice tone="bad">{error}</Notice>}
          <div><Button onClick={() => void start()}>Ativar agora</Button></div>
        </div>
      )}
    </Section>
  )
}

function Toggle({ label, checked, disabled, onChange }: {
  label: string; checked: boolean; disabled: boolean; onChange: (v: boolean) => void
}) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-4">
      <span className="text-sm">{label}</span>
      <input type="checkbox" role="switch" className="h-6 w-6 accent-[var(--color-brand)]"
        checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

function Permissoes({ people, grants, aal2 }: { people: Person[]; grants: Grant[]; aal2: boolean }) {
  const setGrant = useSetGrant()
  const admin = people.find((p) => p.role === 'admin')
  const member = people.find((p) => p.role !== 'admin')
  if (!admin || !member) return null
  const adminOnMember = grantFor(grants, member.id, admin.id)
  const memberOnAdmin = grantFor(grants, admin.id, member.id)
  const disabled = !aal2 || setGrant.isPending

  return (
    <Section title="Permissões entre os membros" id="permissoes">
      <p className="mb-3 text-sm text-muted">
        Só o administrador muda estas opções. {member.name} sempre vê no app o que está liberado.
      </p>
      {!aal2 && (
        <div className="mb-3"><Notice tone="warn">Ative a verificação em duas etapas para mudar permissões.</Notice></div>
      )}
      <div className="divide-y divide-line rounded-3xl bg-card shadow-[var(--shadow-soft)] px-4">
        <Toggle label={`Eu vejo os dados pessoais de ${member.name}`} checked={adminOnMember.can_read} disabled={disabled}
          onChange={(v) => setGrant.mutate({ ...adminOnMember, can_read: v, can_edit: v && adminOnMember.can_edit })} />
        <Toggle label={`Eu edito os dados pessoais de ${member.name}`} checked={adminOnMember.can_edit} disabled={disabled}
          onChange={(v) => setGrant.mutate({ ...adminOnMember, can_edit: v, can_read: v || adminOnMember.can_read })} />
        <Toggle label={`${member.name} vê os meus dados pessoais`} checked={memberOnAdmin.can_read} disabled={disabled}
          onChange={(v) => setGrant.mutate({ ...memberOnAdmin, can_read: v, can_edit: v && memberOnAdmin.can_edit })} />
        <Toggle label={`${member.name} edita os meus dados pessoais`} checked={memberOnAdmin.can_edit} disabled={disabled}
          onChange={(v) => setGrant.mutate({ ...memberOnAdmin, can_edit: v, can_read: v || memberOnAdmin.can_read })} />
      </div>
      {setGrant.isError && <p role="alert" className="mt-2 text-sm text-bad">Não foi possível salvar. Tente de novo.</p>}
    </Section>
  )
}

function Aparencia() {
  const { prefs, setPrefs } = usePrefs()
  const options: { value: Theme; label: string }[] = [
    { value: 'system', label: 'Automático' },
    { value: 'light', label: 'Claro' },
    { value: 'dark', label: 'Escuro' },
  ]
  const pill = (on: boolean) => `flex min-h-11 cursor-pointer items-center rounded-lg border px-4 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand ${on ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card'}`
  return (
    <Section title="Aparência" id="aparencia">
      <div className="flex flex-col gap-4">
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1 text-sm font-medium">Tema</legend>
          {options.map((o) => (
            <label key={o.value} className={pill(prefs.theme === o.value)}>
              <input type="radio" name="tema" className="sr-only" value={o.value} checked={prefs.theme === o.value}
                onChange={() => setPrefs({ theme: o.value })} />
              {o.label}
            </label>
          ))}
        </fieldset>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1 text-sm font-medium">Tamanho da letra <span className="font-normal text-muted">(só neste aparelho)</span></legend>
          {FONT_SCALES.map((f) => (
            <label key={f.id} className={pill(prefs.fontScale === f.id)}>
              <input type="radio" name="letra" className="sr-only" value={f.id} checked={prefs.fontScale === f.id}
                onChange={() => setPrefs({ fontScale: f.id })} />
              {f.label}
            </label>
          ))}
        </fieldset>
        <CidadeClima />
      </div>
    </Section>
  )
}

/** Cidade do clima do Início. Só o nome da cidade sai do aparelho (para o Open-Meteo). */
function CidadeClima() {
  const { weatherCity, setWeatherCity } = useHomePrefs()
  const [city, setCity] = useState(weatherCity ?? '')
  const [prev, setPrev] = useState(weatherCity)
  if (prev !== weatherCity) { setPrev(weatherCity); setCity(weatherCity ?? '') }
  return (
    <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); setWeatherCity(city) }}>
      <div className="grow">
        <Field label="Cidade do clima no Início" hint="Deixe vazio para não mostrar o clima. Só o nome da cidade é enviado ao serviço de clima." maxLength={80}
          value={city} onChange={(e) => setCity(e.target.value)} />
      </div>
      <Button type="submit" variant="secondary">Salvar cidade</Button>
    </form>
  )
}

function Instalar() {
  return (
    <Section title="Instalar no aparelho" id="instalar">
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li><strong>iPhone (Safari):</strong> botão Compartilhar → “Adicionar à Tela de Início”.</li>
        <li><strong>Android (Chrome):</strong> menu ⋮ → “Instalar app”.</li>
        <li><strong>Windows/Mac (Chrome ou Edge):</strong> ícone de instalar na barra de endereço.</li>
      </ul>
    </Section>
  )
}

