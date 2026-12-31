import { useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { grantFor, useSetGrant, type Grant, type Person } from '../../data/household'
import { authErrorMessage } from '../../lib/authErrors'
import { supabase } from '../../lib/supabase'
import { TwoCol } from '../layout/TwoCol'
import { Badge, Panel } from '../plan/parts'
import { Button, Field, Notice } from '../ui'
import { Switch } from './parts'

/** Ajustes › Segurança: duas etapas, permissões (só o administrador muda), Sair e Quem vê o quê. */
export function Seguranca({ me, people, grants }: { me: Person; people: Person[]; grants: Grant[] }) {
  const { status, signOut } = useAuth()
  const aal2 = status.kind === 'ready' && status.aal === 'aal2'
  const main = (
    <>
      <DoisFatores isAdmin={me.role === 'admin'} />
      {me.role === 'admin' && <Permissoes people={people} grants={grants} aal2={aal2} />}
      <Panel id="sair" title="Sair" icon="logout">
        <p className="text-sm text-muted">Sair apaga a sessão e os dados guardados neste aparelho.</p>
        <Button variant="secondary" className="w-fit" onClick={() => void signOut()}>Sair deste aparelho</Button>
      </Panel>
    </>
  )
  const side = (
    <>
      <QuemVe me={me} people={people} grants={grants} />
      <Panel id="protecoes" title="Proteções do app" icon="check">
        <p className="text-sm text-muted">Extratos e faturas são lidos no seu navegador e nunca enviados. Nada financeiro fica guardado para usar sem internet.</p>
      </Panel>
    </>
  )
  return <TwoCol main={main} side={side} sideLabel="Quem vê o quê e proteções" sideAfter />
}

/** Sempre à mostra (regra do app): o que cada um vê do outro, conforme as permissões gravadas. */
function QuemVe({ me, people, grants }: { me: Person; people: Person[]; grants: Grant[] }) {
  const others = people.filter((p) => p.id !== me.id)
  return (
    <Panel id="quem-ve" title="Quem vê o quê" icon="eye">
      <ul className="flex flex-col gap-3 text-sm">
        {others.map((o) => {
          const theyOnMe = grantFor(grants, me.id, o.id)
          const meOnThem = grantFor(grants, o.id, me.id)
          return (
            <li key={o.id} className="flex flex-col gap-3">
              <p><strong>{o.name} vê:</strong> o que você marca como Casa (data, descrição, valor, categoria, parcela e quem pagou)
                {theyOnMe.can_read ? `, e também os seus dados pessoais${theyOnMe.can_edit ? ', podendo editar' : ', sem editar'}.` : '. Seus bancos, cartões e saldos são só seus.'}</p>
              {meOnThem.can_read && <p><strong>Você vê de {o.name}:</strong> os dados pessoais, só com a verificação em duas etapas{meOnThem.can_edit ? ', podendo editar.' : ', sem poder editar.'}</p>}
            </li>
          )
        })}
        <li><strong>Ninguém vê:</strong> senha do banco, número completo do cartão ou CVV, porque o app nunca pede.</li>
      </ul>
    </Panel>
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
    <Panel id="mfa" title="Verificação em duas etapas" icon="check" note={hasMfa ? <Badge tone="ok">ativada</Badge> : <Badge tone="warn">desligada</Badge>}>
      {hasMfa ? (
        <p className="text-sm text-muted">Ativada. Ao entrar, o app pede o código de 6 dígitos do seu app autenticador. Obrigatória para ver dados de outra pessoa.</p>
      ) : enroll ? (
        <form onSubmit={confirm} className="flex flex-col gap-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Instale um app autenticador (Google Authenticator, Microsoft Authenticator ou similar).</li>
            <li>No app, adicione uma conta lendo o QR code abaixo.</li>
            <li>Digite o código de 6 dígitos que aparecer.</li>
          </ol>
          <img src={enroll.qr} alt="QR code para o app autenticador" width={180} height={180} className="rounded-lg bg-white p-2" />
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
          <Button className="w-fit" onClick={() => void start()}>Ativar agora</Button>
        </div>
      )}
    </Panel>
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
    <Panel id="permissoes" title="Permissões entre os membros" icon="users" note={<Badge tone="info">só administrador</Badge>}>
      <p className="text-sm text-muted">Por padrão, cada um vê só o seu, mais o que for marcado como Casa. {member.name} sempre vê no app o que está liberado.</p>
      {!aal2 && <Notice tone="warn">Ative a verificação em duas etapas para mudar permissões.</Notice>}
      <div className="grid gap-x-6 md:grid-cols-2">
        <div className="flex flex-col divide-y divide-line">
          <h3 className="pb-1 text-sm font-semibold text-muted">{admin.name} (você)</h3>
          <Switch label={`Eu vejo os dados pessoais de ${member.name}`} checked={adminOnMember.can_read} disabled={disabled}
            onChange={(v) => setGrant.mutate({ ...adminOnMember, can_read: v, can_edit: v && adminOnMember.can_edit })} />
          <Switch label={`Eu edito os dados pessoais de ${member.name}`} checked={adminOnMember.can_edit} disabled={disabled}
            onChange={(v) => setGrant.mutate({ ...adminOnMember, can_edit: v, can_read: v || adminOnMember.can_read })} />
        </div>
        <div className="flex flex-col divide-y divide-line">
          <h3 className="pb-1 pt-3 text-sm font-semibold text-muted md:pt-0">{member.name}</h3>
          <Switch label={`${member.name} vê os meus dados pessoais`} checked={memberOnAdmin.can_read} disabled={disabled}
            onChange={(v) => setGrant.mutate({ ...memberOnAdmin, can_read: v, can_edit: v && memberOnAdmin.can_edit })} />
          <Switch label={`${member.name} edita os meus dados pessoais`} checked={memberOnAdmin.can_edit} disabled={disabled}
            onChange={(v) => setGrant.mutate({ ...memberOnAdmin, can_edit: v, can_read: v || memberOnAdmin.can_read })} />
        </div>
      </div>
      {setGrant.isError && <p role="alert" className="text-sm text-bad">Não foi possível salvar. Tente de novo.</p>}
    </Panel>
  )
}
