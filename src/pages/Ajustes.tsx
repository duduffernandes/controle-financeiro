import { useState, type FormEvent } from 'react'
import { RegrasCategoria } from '../components/RegrasCategoria'
import { SeusDados } from '../components/SeusDados'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { grantFor, useHousehold, useSetGrant, useUpdateMyName, type Grant, type Person } from '../data/household'
import { supabase } from '../lib/supabase'
import { authErrorMessage } from '../lib/authErrors'
import type { Theme } from '../lib/prefs'
import { usePrefs } from '../lib/PrefsContext'
import { useCategories, useSaveCategory, type Category } from '../data/finance'
import { Button, Field, Notice, Section } from '../components/ui'

export function Ajustes() {
  const { status, signOut } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : ''
  const aal2 = status.kind === 'ready' && status.aal === 'aal2'
  const { data } = useHousehold()
  const me = data?.people.find((p) => p.id === meId)

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Ajustes</h1>
      {me && <Perfil me={me} />}
      <Section title="Regras de importação" id="regras">
        <RegrasCategoria />
      </Section>

      <Section title="Contas e cartões" id="contas-link">
        <Link to="/contas" className="inline-flex min-h-11 items-center rounded-lg border border-line bg-card px-4 font-medium">
          Gerenciar contas e cartões
        </Link>
      </Section>
      {data && <Categorias householdId={data.household.id} />}
      <DoisFatores isAdmin={me?.role === 'admin'} />
      {me?.role === 'admin' && data && <Permissoes people={data.people} grants={data.grants} aal2={aal2} />}
      <Aparencia />
      {meId && <SeusDados meId={meId} />}
      <Instalar />
      <Section title="Ajuda" id="ajuda">
        <a href="https://github.com/duduffernandes/controle-financeiro/blob/main/docs/GUIA.md" target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center rounded-lg border border-line bg-card px-4 font-medium">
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
      <div className="divide-y divide-line rounded-xl border border-line bg-card px-4">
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
  return (
    <Section title="Aparência" id="aparencia">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Tema</legend>
        {options.map((o) => (
          <label key={o.value}
            className={`flex min-h-11 cursor-pointer items-center rounded-lg border px-4 text-sm ${prefs.theme === o.value ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card'}`}>
            <input type="radio" name="tema" className="sr-only" value={o.value} checked={prefs.theme === o.value}
              onChange={() => setPrefs({ theme: o.value })} />
            {o.label}
          </label>
        ))}
      </fieldset>
    </Section>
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

function CategoryRow({ c }: { c: Category }) {
  const save = useSaveCategory()
  const [name, setName] = useState(c.name)
  return (
    <li className="flex items-center gap-2 py-1">
      <label className="sr-only" htmlFor={`cat-${c.id}`}>Nome da categoria</label>
      <input id={`cat-${c.id}`} value={name} maxLength={40} onChange={(e) => setName(e.target.value)}
        onBlur={() => { if (name.trim() && name.trim() !== c.name) save.mutate({ ...c, name: name.trim() }) }}
        className={`min-h-11 grow rounded-lg border border-line bg-card px-3 ${c.archived ? 'text-muted line-through' : ''}`} />
      <Button variant="ghost" onClick={() => save.mutate({ ...c, archived: !c.archived })}>
        {c.archived ? 'Reativar' : 'Arquivar'}
      </Button>
    </li>
  )
}

function Categorias({ householdId }: { householdId: string }) {
  const categories = useCategories()
  const save = useSaveCategory()
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [name, setName] = useState('')
  const list = (categories.data ?? []).filter((c) => c.kind === kind)
  function add(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    save.mutate({ household_id: householdId, name: name.trim(), kind }, { onSuccess: () => setName('') })
  }
  return (
    <Section title="Categorias" id="categorias">
      <p className="mb-3 text-sm text-muted">Compartilhadas pela casa: os dois veem os nomes, nunca os valores pessoais.</p>
      <div role="radiogroup" aria-label="Tipo de categoria" className="mb-3 inline-flex rounded-xl border border-line bg-card p-1">
        {(['expense', 'income'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
            className={`min-h-11 rounded-lg px-4 text-sm ${kind === k ? 'bg-brand text-brand-ink' : ''}`}>
            {k === 'expense' ? 'Gastos' : 'Receitas'}
          </button>
        ))}
      </div>
      <ul className="mb-3">{list.map((c) => <CategoryRow key={c.id} c={c} />)}</ul>
      <form onSubmit={add} className="flex gap-2">
        <label className="sr-only" htmlFor="nova-categoria">Nova categoria</label>
        <input id="nova-categoria" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Nova categoria"
          className="min-h-11 grow rounded-lg border border-line bg-card px-3" />
        <Button type="submit" variant="secondary" disabled={!name.trim() || save.isPending}>Adicionar</Button>
      </form>
      {save.isError && <p role="alert" className="mt-2 text-sm text-bad">Não foi possível salvar (o nome já existe?).</p>}
    </Section>
  )
}
