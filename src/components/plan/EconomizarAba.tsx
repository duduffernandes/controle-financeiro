import { useEffect, useState } from 'react'
import { MetaProxima } from '../home/MetaProxima'
import { useSavings, type SaveView } from '../save/useSavings'
import { TwoCol } from '../layout/TwoCol'
import { Money } from '../Money'
import { Button, Esqueleto, Info, Notice } from '../ui'
import { SavingCard, useActOnSaving } from '../../pages/Economizar'
import { useViewer } from '../../data/viewer'
import { formatCents } from '../../lib/money'
import { formatDateBR } from '../../lib/dates'
import { monthLabel, monthOf } from '../../lib/months'
import { Badge, PaceBar, Panel, Tile, Tiles, panel } from './parts'

/** Planejamento › Economizar: sugestões (Vou fazer / Adiar 30 dias / Ignorar), o que estou fazendo e as ignoradas. */
export function EconomizarAba({ view, onSummary }: { view: SaveView; onSummary: (s: string) => void }) {
  const { meId } = useViewer()
  const s = useSavings(view)
  const act = useActOnSaving(view, s.today)
  const [showHidden, setShowHidden] = useState(false)

  const monthly = s.top.reduce((t, x) => t + (x.monthly ?? 0), 0)
  const saved = s.doing.reduce((t, d) => t + (d.result?.saved ?? 0), 0)
  const since = s.doing.map((d) => d.action.started_on).sort()[0]

  useEffect(() => {
    if (s.loading) return
    onSummary(s.top.length === 0 ? 'Nenhuma sugestão nova'
      : `${s.top.length} ${s.top.length === 1 ? 'sugestão nova' : 'sugestões novas'}${monthly > 0 ? ` · ${formatCents(monthly)} por mês` : ''}`)
  }, [s.loading, s.top.length, monthly, onSummary])

  if (s.loading) return <Esqueleto linhas={3} texto="Carregando sugestões…" />

  const main = (
    <>
      <div className="flex flex-col">
        <h2 className="text-xl font-bold">Sugestões de economia</h2>
        <Info sobre="das sugestões de economia">
          {view === 'personal'
            ? 'Sugestões a partir dos seus lançamentos pessoais. Regras automáticas, sem inteligência artificial; nada sai do seu aparelho além do que já está salvo.'
            : 'Sugestões a partir só do que está marcado como Casa (dos dois). Nada pessoal entra aqui.'}
        </Info>
      </div>
      {s.top.length === 0 ? (
        <Notice tone="ok">Nenhuma sugestão agora. Elas aparecem com pelo menos 3 meses de lançamentos (importe extratos antigos para ajudar).</Notice>
      ) : (
        <ol className="flex flex-col gap-3" aria-label="Sugestões">
          {s.top.map((sug) => <SavingCard key={sug.key} sug={sug} view={view} itemsById={s.itemsById} onAct={(st) => act(sug, st)} busy={act.busy} />)}
        </ol>
      )}
      {s.more > 0 && <p className="text-sm text-muted">Mais {s.more} sugest{s.more > 1 ? 'ões' : 'ão'} aparece{s.more > 1 ? 'm' : ''} quando você decidir sobre estas.</p>}

      {s.doing.length > 0 && (
        <section aria-labelledby="em-andamento" className="flex flex-col gap-3">
          <h2 id="em-andamento" className="text-lg font-bold">Você está fazendo · {s.doing.length}</h2>
          <ul className="flex flex-col gap-3">
            {s.doing.map(({ action, result }) => {
              const goal = action.estimate_cents !== null && result && result.months > 0 ? action.estimate_cents * result.months : null
              return (
                <li key={action.id} className={panel}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="min-w-0 font-bold">{action.title}</h3>
                    <Badge tone="info">acompanhando</Badge>
                  </div>
                  <Tiles>
                    <Tile label="Meta/mês">{action.estimate_cents !== null ? <Money cents={action.estimate_cents} /> : '—'}</Tile>
                    <Tile label="Realizado" tone={result && result.saved > 0 ? 'ok' : undefined}>{result ? <Money cents={result.saved} /> : '—'}</Tile>
                  </Tiles>
                  {goal !== null && result && (
                    <PaceBar pct={goal > 0 ? (result.saved / goal) * 100 : 0} tone={result.saved >= goal ? 'ok' : 'brand'}
                      label={`${action.title}: economizou ${formatCents(result.saved)} de ${formatCents(goal)} esperados`} />
                  )}
                  <p className="text-sm">
                    {result === null ? <>Decidido em {formatDateBR(action.started_on)}. Esta não tem como medir automaticamente.</>
                      : result.months === 0 ? <>Decidido em {formatDateBR(action.started_on)}. A economia aparece quando fechar o primeiro mês completo depois disso.</>
                        : result.saved > 0 ? <>Economia realizada: <Money cents={result.saved} className="font-semibold text-ok" /> em {result.months} {result.months > 1 ? 'meses' : 'mês'}.</>
                          : <>Ainda não caiu: no último mês foram <Money cents={result.lastMonth ?? 0} />, contra <Money cents={action.baseline_cents ?? 0} /> antes.</>}
                  </p>
                  <Button variant="ghost" className="w-fit" onClick={() => act.decide.mutate({ remove: action.id })}>
                    Parar de acompanhar<span className="sr-only">: {action.title}</span>
                  </Button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {s.hidden.length > 0 && (
        <section aria-labelledby="ignoradas" className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="ignoradas" className="font-bold">Ignoradas e adiadas · {s.hidden.length}</h2>
            <Button variant="ghost" aria-expanded={showHidden} onClick={() => setShowHidden(!showHidden)}>
              {showHidden ? 'Esconder' : 'Ver e voltar a mostrar'}
            </Button>
          </div>
          {showHidden && (
            <ul className="flex flex-col divide-y divide-line text-sm">
              {s.hidden.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                  <span className="min-w-0">{a.title} · {a.status === 'ignored' ? 'ignorada' : `adiada até ${formatDateBR(a.snoozed_until ?? '')}`}</span>
                  <Button variant="ghost" onClick={() => act.decide.mutate({ remove: a.id })}>Voltar a mostrar<span className="sr-only">: {a.title}</span></Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  )

  const side = (
    <>
      {meId && <MetaProxima meId={meId} today={s.today} />}
      <Panel id="da-para" title="Dá para economizar" icon="sparkles" note="sugestões abertas">
        <Tiles>
          <Tile label="Por mês" tone="ok"><Money cents={monthly} /></Tile>
          <Tile label="Por ano" tone="ok"><Money cents={monthly * 12} /></Tile>
        </Tiles>
      </Panel>
      <Panel id="ja-economizado" title="Já economizado" icon="check">
        {s.doing.length === 0 ? <p className="text-sm text-muted">Escolha “Vou fazer” numa sugestão e o app mede quanto você economizou, mês a mês.</p> : (
          <Tiles>
            <Tile label="Realizado" tone={saved > 0 ? 'ok' : undefined}><Money cents={saved} /></Tile>
            <Tile label="Desde">{since ? monthLabel(monthOf(since)).toLowerCase() : '—'}</Tile>
          </Tiles>
        )}
      </Panel>
    </>
  )

  return <TwoCol main={main} side={side} sideLabel="Resumo da economia" />
}
