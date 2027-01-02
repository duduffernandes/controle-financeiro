import { useState } from 'react'
import { Link } from 'react-router'
import { useSaveAccount, useSaveCard } from '../../data/finance'
import { bestPurchaseDay } from '../../domain/cardView'
import { invoiceDue, invoiceMonthOf } from '../../domain/planning'
import { cutoffDate } from '../../domain/average'
import { formatDateBR } from '../../lib/dates'
import { useMedia } from '../../lib/useMedia'
import { Icon } from '../icons'
import { Sheet } from '../layout/Sheet'
import { TwoCol } from '../layout/TwoCol'
import { Money } from '../Money'
import { Badge, Panel, PaceBar, Tile, Tiles, panel } from '../plan/parts'
import { useToast } from '../Toast'
import { Button, Notice } from '../ui'
import { Conferir } from './ContasAba'
import type { ContasData } from './useContas'
import { UltimaImportacao } from '../importar/UltimaImportacao'

type Crd = ContasData['cards'][number]

/** Contas e cartões › Cartões: caixas por cartão (fatura aberta, limite, fecha/vence/melhor dia) e Conferir fatura. */
export function CartoesAba({ d, readOnly, onEdit, onNew }: { d: ContasData; readOnly: boolean; onEdit: (id: string) => void; onNew: () => void }) {
  const wide = useMedia('(min-width: 1024px)')
  const [checking, setChecking] = useState<string | null>(d.cards[0]?.row.id ?? null)
  const [sheet, setSheet] = useState(false)
  const target = d.cards.find((c) => c.row.id === checking) ?? null
  const open = d.cards.reduce((s, c) => s + c.o.openExpectedCents, 0)
  const free = d.cards.reduce((s, c) => s + Math.max(0, c.o.limit?.available ?? 0), 0)
  const anyLimit = d.cards.some((c) => c.o.limit)

  if (d.cards.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="info">Nenhum cartão cadastrado.</Notice>
        {!readOnly && <Button className="w-fit" onClick={onNew}>+ Cadastrar cartão</Button>}
      </div>
    )
  }

  const main = (
    <>
      <ul aria-label="Seus cartões" className="grid min-w-0 gap-4 md:grid-cols-2">
        {d.cards.map((c) => (
          <li key={c.row.id} className="min-w-0">
            <CardBox c={c} today={d.today} behind={d.behind('card', c.row.id)} readOnly={readOnly} active={wide && checking === c.row.id}
              onCheck={() => { setChecking(c.row.id); if (!wide) setSheet(true) }} onEdit={() => onEdit(c.row.id)} />
          </li>
        ))}
      </ul>
      <p className="flex items-start gap-2 text-sm text-muted">
        <Icon name="info" size={16} className="mt-0.5 shrink-0" />
        <span>Todas as faturas (abertas, fechadas e futuras) e as parcelas ficam em{' '}
          <Link className="font-semibold text-brand underline-offset-2 hover:underline" to="/planejar?aba=parcelas">Planejamento → Parcelas e faturas</Link>.</span>
      </p>
    </>
  )
  const side = (
    <>
      <Panel id="todos-cartoes" title="Todos os cartões" icon="card">
        <Tiles>
          <Tile label="Faturas abertas" tone="warn"><Money cents={open} /></Tile>
          <Tile label="Limite livre" tone="ok">{anyLimit ? <Money cents={free} /> : '—'}</Tile>
        </Tiles>
      </Panel>
      {target && (
        <Panel id="conferir-fatura-aside" title={`Conferir fatura · ${target.row.nickname}`} icon="check">
          <Conferir key={target.row.id} appCents={target.o.openExpectedCents - target.o.openProjectedCents} what="fatura" />
        </Panel>
      )}
    </>
  )
  return (
    <>
      {wide ? <TwoCol main={main} side={side} sideLabel="Resumo e conferir fatura" /> : <div className="flex flex-col gap-4">{main}</div>}
      {!wide && (
        <Sheet open={sheet && target !== null} onClose={() => setSheet(false)} title={`Conferir fatura · ${target?.row.nickname ?? ''}`}>
          {target && <Conferir appCents={target.o.openExpectedCents - target.o.openProjectedCents} what="fatura" />}
        </Sheet>
      )}
    </>
  )
}

function CardBox({ c, today, behind, readOnly, active, onCheck, onEdit }: {
  c: Crd; today: string; behind: boolean; readOnly: boolean; active: boolean; onCheck: () => void; onEdit: () => void
}) {
  const r = c.row
  const cycle = invoiceMonthOf(today, r.closing_day)
  const close = cutoffDate(cycle, r.closing_day)
  const due = invoiceDue(cycle, r.closing_day, r.due_day)
  const best = bestPurchaseDay({ closingDay: r.closing_day, dueDay: r.due_day }, today)
  const usedPct = c.o.limit && c.o.limit.total > 0 ? ((c.o.limit.total - c.o.limit.available) / c.o.limit.total) * 100 : 0
  const id = `cartao-box-${r.id}`
  return (
    <section aria-labelledby={id} className={`${panel} h-full ${active ? 'ring-2 ring-brand' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <h2 id={id} className="flex min-w-0 items-center gap-2 font-bold">
          <Icon name="card" size={18} className="shrink-0 text-muted" />
          <span className="min-w-0 break-words">{r.nickname}{r.last4 ? <> <span aria-hidden="true">•••</span><span className="sr-only">final</span>{r.last4}</> : null}</span>
        </h2>
        {c.o.limit && <Badge tone={usedPct >= 80 ? 'warn' : 'muted'}>{Math.round(usedPct)}% do limite</Badge>}
      </div>
      <p className="text-xs text-muted">{r.institution} · fatura aberta</p>
      <p className="num text-3xl font-extrabold"><Money cents={c.o.openExpectedCents} /></p>
      {c.o.openProjectedCents > 0 && <p className="text-xs text-muted">Inclui <Money cents={c.o.openProjectedCents} /> de parcelas estimadas</p>}
      {c.o.limit ? (
        <>
          <PaceBar pct={usedPct} tone={c.o.limit.available < 0 ? 'bad' : usedPct >= 80 ? 'warn' : 'ok'} label={`${r.nickname}: ${Math.round(usedPct)}% do limite usado`} />
          <p className="text-xs text-muted">{Math.round(usedPct)}% do limite de <Money cents={c.o.limit.total} /> · disponível <Money cents={c.o.limit.available} /></p>
        </>
      ) : <p className="text-xs text-muted">Limite não informado (vem sozinho ao importar a fatura em PDF).</p>}
      <dl className="grid grid-cols-3 gap-2">
        <Tile label="Fecha">{formatDateBR(close).slice(0, 5)}</Tile>
        <Tile label="Vence">{formatDateBR(due).slice(0, 5)}</Tile>
        <Tile label="Melhor dia" tone="ok">Dia {best.day}</Tile>
      </dl>
      <UltimaImportacao batch={c.last} today={today} behind={behind} kind="card" />
      <div className="mt-auto flex flex-wrap gap-2">
        <Button aria-pressed={active || undefined} onClick={onCheck}>Conferir fatura<span className="sr-only"> de {r.nickname}</span></Button>
        <Link to={`/planejar?aba=parcelas&cartao=${r.id}`} className="inline-flex min-h-11 items-center rounded-full px-4 font-semibold text-brand hover:bg-card2">
          Ver faturas<span className="sr-only"> de {r.nickname}</span>
        </Link>
        {!readOnly && <Button variant="ghost" onClick={onEdit}>Editar<span className="sr-only"> {r.nickname}</span></Button>}
      </div>
    </section>
  )
}

/** Contas e cartões › Arquivados: some das listas e da importação; os lançamentos continuam nos relatórios. */
export function Arquivados({ d, readOnly }: { d: ContasData; readOnly: boolean }) {
  const saveAccount = useSaveAccount()
  const saveCard = useSaveCard()
  const toast = useToast()
  const done = (name: string) => toast({ message: `${name} voltou para a lista.` })
  const main = d.archived.length === 0 ? <Notice tone="info">Nada arquivado.</Notice> : (
    <section aria-label="Itens arquivados" className={`${panel} p-0`}>
      <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1fr)_7rem_minmax(0,12rem)_8rem] gap-3 rounded-t-3xl border-b border-line bg-card2 px-4 py-2.5 text-xs font-semibold text-muted md:grid">
        <span>Item</span><span>Tipo</span><span>Lançamentos</span><span />
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {d.archived.map((x) => (
          <li key={x.id} className="flex flex-col gap-2 px-4 py-3 md:grid md:grid-cols-[minmax(0,1fr)_7rem_minmax(0,12rem)_8rem] md:items-center md:gap-3">
            <span className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-card2"><Icon name={x.kind === 'card' ? 'card' : 'bank'} size={18} /></span>
              <span className="min-w-0"><strong className="block truncate">{x.name}</strong><span className="block truncate text-xs text-muted">{x.institution}</span></span>
            </span>
            <span className="text-sm text-muted">{x.kind === 'card' ? 'Cartão' : 'Conta'}</span>
            <span className="text-sm text-muted">{x.count} (continuam nos relatórios)</span>
            <span className="flex md:justify-end">
              {!readOnly && (
                <Button disabled={saveAccount.isPending || saveCard.isPending} onClick={() => void (x.kind === 'card'
                  ? saveCard.mutateAsync({ ...x.row, archived: false } as Parameters<typeof saveCard.mutate>[0])
                  : saveAccount.mutateAsync({ ...x.row, archived: false } as Parameters<typeof saveAccount.mutate>[0])).then(() => done(x.name), () => toast({ message: 'Não foi possível reativar.' }))}>
                  Reativar<span className="sr-only"> {x.name}</span>
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
  const side = (
    <Panel id="sobre-arquivados" title="Arquivados" icon="info">
      <p className="text-sm text-muted">Arquivar esconde a conta ou o cartão das listas e da importação. Os lançamentos antigos continuam nos gráficos e no histórico. Nada é apagado.</p>
    </Panel>
  )
  return <TwoCol main={main} side={side} sideLabel="Sobre os arquivados" />
}
