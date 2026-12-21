import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useHousehold } from '../data/household'
import { whoSeesMyData } from '../lib/accessSummary'
import { Notice } from '../components/ui'

export function Inicio() {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : ''
  const hasMfa = status.kind === 'ready' && status.hasMfa
  const { data, isPending, isError, refetch } = useHousehold()

  if (isPending) return <p aria-live="polite">Carregando…</p>
  if (isError)
    return (
      <Notice tone="bad">
        Não foi possível carregar seus dados.{' '}
        <button className="underline" onClick={() => void refetch()}>Tentar de novo</button>
      </Notice>
    )
  if (!data)
    return (
      <Notice tone="warn">
        Seu login funciona, mas você ainda não faz parte de uma casa. Peça ao administrador para concluir a
        configuração.
      </Notice>
    )

  const me = data.people.find((p) => p.id === meId)
  const visibility = whoSeesMyData(meId, data.people, data.grants)

  return (
    <div className="flex flex-col gap-6">
      <header>
        <p className="text-sm text-muted">{data.household.name}</p>
        <h1 className="text-2xl font-semibold">Olá, {me?.name ?? 'você'}</h1>
      </header>

      {!hasMfa && (
        <Notice tone="warn">
          <strong>Recomendado:</strong> ative a verificação em duas etapas.{' '}
          {me?.role === 'admin' && 'Ela é obrigatória para você ver os dados pessoais dos outros membros. '}
          <Link to="/ajustes" className="underline">Ativar em Ajustes</Link>
        </Notice>
      )}

      <section aria-labelledby="privacidade" className="rounded-xl border border-line bg-card p-4">
        <h2 id="privacidade" className="mb-2 font-semibold">Quem vê o quê</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {visibility.map((line) => <li key={line}>{line}</li>)}
          <li>Tudo marcado como Casa é visível para os dois, sem banco, cartão ou saldo.</li>
        </ul>
      </section>

      <section aria-labelledby="proximos" className="text-sm text-muted">
        <h2 id="proximos" className="mb-1 font-semibold text-ink">Em construção</h2>
        <p>Contas, lançamentos, importação de extratos e o comparativo com a média chegam nas próximas fases.</p>
      </section>
    </div>
  )
}
