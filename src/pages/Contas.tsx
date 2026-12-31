import { Link, useSearchParams } from 'react-router'
import { useViewer } from '../data/viewer'
import { CartoesAba, Arquivados } from '../components/contas/CartoesAba'
import { ContasAba } from '../components/contas/ContasAba'
import { AccountForm, CardForm } from '../components/contas/forms'
import { useContas } from '../components/contas/useContas'
import { Icon } from '../components/icons'
import { PageTop } from '../components/layout/PageTop'
import { SectionTabs, pickTab, type TabItem } from '../components/layout/SectionTabs'
import { Sheet } from '../components/layout/Sheet'
import { Button, Notice } from '../components/ui'
import { formatCents } from '../lib/money'

type Tab = 'contas' | 'cartoes' | 'arquivados'

/** Contas e cartões: Contas, Cartões e Arquivados. Tudo pessoal (só quem foi liberado em Ajustes vê, sem editar). */
export function Contas() {
  const { meId, people, readable, nameOf } = useViewer()
  const [params, setParams] = useSearchParams()
  const set = (p: Record<string, string | null>) => {
    const n = new URLSearchParams(params)
    for (const [k, v] of Object.entries(p)) { if (v === null) n.delete(k); else n.set(k, v) }
    setParams(n, { replace: true })
  }
  const chosen = params.get('de')
  const ownerId = chosen && readable.some((p) => p.id === chosen) ? chosen : meId
  const readOnly = ownerId !== meId
  const d = useContas(ownerId)
  const tabs: readonly TabItem<Tab>[] = [
    { id: 'contas', label: `Contas · ${d.accounts.length}` },
    { id: 'cartoes', label: `Cartões · ${d.cards.length}` },
    { id: 'arquivados', label: `Arquivados · ${d.archived.length}` },
  ]
  const tab = pickTab(tabs, params.get('aba'), 'contas')
  const editing = params.get('editar')
  const editAccount = d.rawAccounts.find((a) => a.id === editing)
  const editCard = d.cards.find((c) => c.row.id === editing)?.row
  // A janela avisa ao fechar (também depois de salvar): só mexe na URL se ainda houver o que fechar,
  // para não voltar para esta tela quando a pessoa já foi para outra
  const closeEdit = () => { if (new URLSearchParams(window.location.hash.split('?')[1] ?? '').has('editar')) set({ editar: null }) }
  const sheetTitle = editing === 'nova-conta' ? 'Nova conta' : editing === 'novo-cartao' ? 'Novo cartão' : editAccount ? 'Editar conta' : editCard ? 'Editar cartão' : ''

  const total = d.accounts.reduce((s, a) => s + a.balance, 0)
  const open = d.cards.reduce((s, c) => s + c.o.openExpectedCents, 0)
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const subtitle = d.loading ? undefined
    : tab === 'cartoes' ? `${formatCents(open)} em faturas abertas · ${plural(d.cards.length, 'cartão', 'cartões')}`
      : tab === 'arquivados' ? plural(d.archived.length, 'item arquivado', 'itens arquivados')
        : `Saldo total ${formatCents(total)} · ${plural(d.accounts.length, 'conta ativa', 'contas ativas')}`
  const otherName = people.find((p) => p.id !== meId)?.name ?? 'O outro membro'

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageTop title="Contas e cartões" subtitle={subtitle} controls={<>
        {readable.length > 0 && meId && (
          <div role="radiogroup" aria-label="De quem" className="flex rounded-full bg-card p-1 shadow-sm md:bg-card2 md:shadow-none">
            {[{ id: meId, name: 'Minhas' }, ...readable.map((p) => ({ id: p.id, name: p.name }))].map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={ownerId === p.id}
                onClick={() => set({ de: p.id === meId ? null : p.id, editar: null })}
                className={`min-h-10 rounded-full px-4 text-sm font-semibold ${ownerId === p.id ? 'bg-brand text-brand-ink' : 'text-muted'}`}>{p.name}</button>
            ))}
          </div>
        )}
        <Link to="/importar" className="inline-flex min-h-11 items-center gap-1 rounded-full bg-card px-4 font-semibold shadow-sm hover:brightness-95 md:bg-card2 md:shadow-none">
          <Icon name="upload" size={18} /> Importar arquivo
        </Link>
        {!readOnly && (tab === 'cartoes'
          ? <Button onClick={() => set({ editar: 'novo-cartao' })}>+ Novo cartão</Button>
          : <Button onClick={() => set({ editar: 'nova-conta' })}>+ Nova conta</Button>)}
      </>} />
      <SectionTabs label="Seções de contas e cartões" tabs={tabs} value={tab} onChange={(t) => set({ aba: t === 'contas' ? null : t, editar: null })} />
      {readOnly && ownerId && <Notice tone="info">Você está vendo as contas de {nameOf(ownerId)}, sem poder editar.</Notice>}

      {d.loading ? <p className="text-sm text-muted">Carregando…</p> : (
        <>
          {tab === 'contas' && (
            <ContasAba d={d} readOnly={readOnly} selected={params.get('conta')} onSelect={(id) => set({ conta: id })}
              onEdit={(id) => set({ editar: id })} onNew={() => set({ editar: 'nova-conta' })} />
          )}
          {tab === 'cartoes' && <CartoesAba d={d} readOnly={readOnly} onEdit={(id) => set({ editar: id })} onNew={() => set({ editar: 'novo-cartao' })} />}
          {tab === 'arquivados' && <Arquivados d={d} readOnly={readOnly} />}
        </>
      )}

      {!readOnly && (
        <Sheet open={sheetTitle !== ''} onClose={closeEdit} title={sheetTitle}>
          {editing === 'nova-conta' && <AccountForm onDone={closeEdit} />}
          {editAccount && <AccountForm key={editAccount.id} initial={editAccount} onDone={closeEdit} />}
          {editing === 'novo-cartao' && <CardForm accounts={d.accounts.map((a) => a.row)} onDone={closeEdit} />}
          {editCard && <CardForm key={editCard.id} initial={editCard} accounts={d.accounts.map((a) => a.row)} onDone={closeEdit} />}
        </Sheet>
      )}

      <p className="flex items-start gap-2 rounded-3xl bg-card px-4 py-3 text-sm text-muted shadow-[var(--shadow-soft)]">
        <Icon name="eye" size={16} className="mt-0.5 shrink-0" />
        <span>
          <strong className="text-ink">Quem vê o quê: </strong>
          {readOnly
            ? `Estas são as contas de ${ownerId ? nameOf(ownerId) : 'outra pessoa'}, liberadas para você ver em Ajustes, sem editar.`
            : `Suas contas, cartões e saldos são só seus (e de quem você liberou em Ajustes). ${otherName} vê apenas os gastos que você marca como Casa. Nunca pedimos senha do banco, número completo do cartão ou CVV.`}
        </span>
      </p>
    </div>
  )
}
