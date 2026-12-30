import { useState } from 'react'
import { Link } from 'react-router'
import { Money } from '../components/Money'
import { MetaProxima } from '../components/home/MetaProxima'
import { useSavings, type SaveView } from '../components/save/useSavings'
import { useToast } from '../components/Toast'
import { Button, Esqueleto, Info, Notice, Pill } from '../components/ui'
import { Icon } from '../components/icons'
import { useDecideSuggestion } from '../data/finance'
import { useViewer } from '../data/viewer'
import type { Saving, SpendItem } from '../domain/savings'
import { formatDateBR } from '../lib/dates'
import { monthOf } from '../lib/months'

const addDays = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10)

/** Aba Economizar de Planejar: meta mais próxima no topo e as sugestões de economia (Meu ou Casa). */
/** Vou fazer / Adiar 30 dias / Ignorar uma sugestão (guarda só a decisão). */
export function useActOnSaving(view: SaveView, today: string) {
  const decide = useDecideSuggestion()
  const toast = useToast()
  const act = (sug: Saving, status: 'doing' | 'snoozed' | 'ignored') => {
    decide.mutate({
      upsert: {
        view, key: sug.key, status, snoozed_until: status === 'snoozed' ? addDays(today, 30) : null, title: sug.title,
        baseline_cents: sug.baseline, estimate_cents: sug.monthly, target: sug.target, started_on: today,
      },
    }, {
      onSuccess: () => toast({
        message: status === 'doing' ? 'Combinado! Vou acompanhar nos próximos meses.' : status === 'snoozed' ? 'Adiada por 30 dias.' : 'Não vou mostrar de novo.',
      }),
      onError: () => toast({ message: 'Não foi possível salvar.' }),
    })
  }
  return Object.assign(act, { busy: decide.isPending, decide })
}

export function Economizar({ view }: { view: SaveView }) {
  const { meId } = useViewer()
  const s = useSavings(view)
  const [showHidden, setShowHidden] = useState(false)

  const act = useActOnSaving(view, s.today)

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {meId && <MetaProxima meId={meId} today={s.today} />}
      <div className="flex flex-col">
        <h2 className="text-xl font-bold">Sugestões de economia</h2>
        <Info sobre="das sugestões de economia">
          {view === 'personal'
            ? 'Sugestões a partir dos seus lançamentos pessoais. Regras automáticas, sem inteligência artificial; nada sai do seu aparelho além do que já está salvo.'
            : 'Sugestões a partir só do que está marcado como Casa (dos dois). Nada pessoal entra aqui.'}
        </Info>
      </div>

      {s.loading ? <Esqueleto linhas={2} texto="Carregando sugestões…" /> : (
        <>
          {s.top.length === 0 ? (
            <Notice tone="ok">
              Nenhuma sugestão agora. Elas aparecem com pelo menos 3 meses de lançamentos (importe extratos antigos para ajudar).
            </Notice>
          ) : (
            <ol className="flex flex-col gap-3" aria-label="Sugestões">
              {s.top.map((sug) => <SavingCard key={sug.key} sug={sug} view={view} itemsById={s.itemsById} onAct={(st) => act(sug, st)} busy={act.busy} />)}
            </ol>
          )}
          {s.more > 0 && <p className="text-sm text-muted">Mais {s.more} sugest{s.more > 1 ? 'ões' : 'ão'} aparece{s.more > 1 ? 'm' : ''} quando você decidir sobre estas.</p>}

          {s.doing.length > 0 && (
            <section aria-labelledby="em-andamento" className="flex flex-col gap-2">
              <h2 id="em-andamento" className="text-lg font-semibold">Vou fazer: acompanhamento</h2>
              <ul className="flex flex-col divide-y divide-line rounded-3xl bg-card shadow-[var(--shadow-soft)]">
                {s.doing.map(({ action, result }) => (
                  <li key={action.id} className="flex flex-col gap-1 px-4 py-3">
                    <span className="font-medium">{action.title}</span>
                    <span className="text-sm">
                      {result === null ? <>Decidido em {formatDateBR(action.started_on)}. Esta não tem como medir automaticamente.</>
                        : result.months === 0 ? <>Decidido em {formatDateBR(action.started_on)}. A economia aparece quando fechar o primeiro mês completo depois disso.</>
                          : result.saved > 0 ? <>Economia realizada: <Money cents={result.saved} className="font-semibold text-ok" /> em {result.months} {result.months > 1 ? 'meses' : 'mês'}.</>
                            : <>Ainda não caiu: no último mês foram <Money cents={result.lastMonth ?? 0} />, contra <Money cents={action.baseline_cents ?? 0} /> antes.</>}
                      {action.estimate_cents !== null && <span className="text-muted"> (estimativa era <Money cents={action.estimate_cents} />/mês)</span>}
                    </span>
                    <Button variant="ghost" className="w-fit" onClick={() => act.decide.mutate({ remove: action.id })}>Parar de acompanhar</Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {s.hidden.length > 0 && (
            <section className="flex flex-col gap-2">
              <Button variant="ghost" className="w-fit" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)}>
                Adiadas e ignoradas ({s.hidden.length})
              </Button>
              {showHidden && (
                <ul className="flex flex-col gap-1 text-sm">
                  {s.hidden.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>{a.title} · {a.status === 'ignored' ? 'ignorada' : `adiada até ${formatDateBR(a.snoozed_until ?? '')}`}</span>
                      <Button variant="ghost" onClick={() => act.decide.mutate({ remove: a.id })}>Voltar a mostrar</Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

export function SavingCard({ sug, view, itemsById, onAct, busy, compact = false }: {
  sug: Saving; view: SaveView; itemsById: Map<string, SpendItem>; onAct?: (s: 'doing' | 'snoozed' | 'ignored') => void; busy?: boolean; compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [more, setMore] = useState(false)
  const evidence = sug.evidence.map((id) => itemsById.get(id)).filter((i): i is SpendItem => i !== undefined)
    .sort((a, b) => b.date.localeCompare(a.date))
  const linkOf = (i: SpendItem) => (view === 'personal' ? `/lancamentos/${i.id}` : `/casa?mes=${monthOf(i.date)}#lista-casa`)
  const Tag = compact ? 'div' : 'li'
  return (
    <Tag className="flex min-w-0 flex-col gap-2 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-ok-bg text-ok" aria-hidden="true"><Icon name="sparkles" size={22} /></span>
        <div className="flex min-w-0 grow flex-wrap items-start justify-between gap-2">
          <h3 className="min-w-0 font-bold">{sug.title}</h3>
          {sug.monthly !== null && sug.yearly !== null && (
            <span className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
              <Pill kind="down_good">Economia de <Money cents={sug.yearly} />/ano</Pill>
              <span className="text-sm text-muted"><Money cents={sug.monthly} />/mês</span>
            </span>
          )}
        </div>
      </div>
      <p className="text-sm">{sug.found}</p>
      <p className="text-sm"><strong>O que fazer:</strong> {sug.action}</p>
      {!compact && <p className="text-sm text-muted"><strong>A conta:</strong> {sug.math}</p>}
      {!compact && evidence.length > 0 && (
        <div>
          <Button variant="ghost" className="w-fit" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Esconder' : 'Ver'} os lançamentos ({evidence.length})
          </Button>
          {open && (
            <ul className="mt-1 flex flex-col divide-y divide-line text-sm">
              {evidence.map((i) => (
                <li key={i.id}>
                  <Link to={linkOf(i)} className="flex min-h-11 items-center justify-between gap-2 hover:bg-card2">
                    <span className="min-w-0 truncate">{formatDateBR(i.date)} · {i.description}</span>
                    <Money cents={i.cents} className="shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {onAct && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => onAct('doing')}>Vou fazer</Button>
          <Button variant="secondary" aria-expanded={more} onClick={() => setMore(!more)}>
            Mais opções<span className="sr-only">: {sug.title}</span>
          </Button>
          {more && (
            <span className="flex w-full flex-wrap gap-2">
              <Button variant="ghost" disabled={busy} onClick={() => onAct('snoozed')}>Adiar 30 dias</Button>
              <Button variant="ghost" disabled={busy} onClick={() => onAct('ignored')}>Ignorar</Button>
            </span>
          )}
        </div>
      )}
    </Tag>
  )
}
