import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useHousehold } from '../data/household'
import { whoSeesMyData } from '../lib/accessSummary'
import { Notice } from '../components/ui'
import { Money } from '../components/Money'
import { toTx, useAccounts, useTransactions } from '../data/finance'
import { currentBalance } from '../domain/rules'
import { useMemo } from 'react'

export function Inicio() {
  const { status } = useAuth()
  const meId = status.kind === 'ready' ? status.session.user.id : ''
  const hasMfa = status.kind === 'ready' && status.hasMfa
  const { data, isPending, isError, refetch } = useHousehold()
  const accounts = useAccounts(meId || null)
  const txs = useTransactions(meId || null)
  const bank = useMemo(() => {
    const all = (txs.data ?? []).map(toTx)
    return (accounts.data ?? []).filter((a) => !a.archived).reduce((s, a) => s + currentBalance(
      { id: a.id, ownerId: a.owner_id, referenceBalanceCents: a.reference_balance_cents, referenceDate: a.reference_date }, all), 0)
  }, [accounts.data, txs.data])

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

      <section aria-labelledby="saldo" className="rounded-xl border border-line bg-card p-4">
        <h2 id="saldo" className="text-sm text-muted">Saldo bancário (suas contas)</h2>
        {accounts.data && accounts.data.length === 0 ? (
          <p className="mt-1">Cadastre suas contas para ver o saldo. <Link to="/contas" className="underline">Cadastrar</Link></p>
        ) : (
          <Link to="/contas" className="mt-1 block text-3xl font-semibold"><Money cents={bank} /></Link>
        )}
        <p className="mt-1 text-sm text-muted">Inclui 100% do que você pagou pela casa. O "disponível de verdade" e a média chegam na Fase 4.</p>
      </section>

      <section aria-labelledby="privacidade" className="rounded-xl border border-line bg-card p-4">
        <h2 id="privacidade" className="mb-2 font-semibold">Quem vê o quê</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {visibility.map((line) => <li key={line}>{line}</li>)}
          <li>Tudo marcado como Casa é visível para os dois, sem banco, cartão ou saldo.</li>
        </ul>
      </section>

      <section aria-labelledby="proximos" className="text-sm text-muted">
        <h2 id="proximos" className="mb-1 font-semibold text-ink">Em construção</h2>
        <p>Importação de extratos, comparativo com a média e acerto da casa chegam nas próximas fases.</p>
      </section>
    </div>
  )
}
