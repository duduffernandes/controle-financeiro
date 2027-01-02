import { Link } from 'react-router'
import { useSaveRule } from '../../data/finance'
import { useHomePrefs } from '../../data/homePrefs'
import { labelOf } from '../../domain/categoryTree'
import { learnedSuggestions } from '../../domain/importScreen'
import { Icon } from '../icons'
import { useRegras, dismissKeys } from '../ajustes/Regras'
import { TwoCol } from '../layout/TwoCol'
import { Panel, Tile, panel } from '../plan/parts'
import { useToast } from '../Toast'
import { Button } from '../ui'
import type { ImportDone } from './Conferir'

const link = 'inline-flex min-h-11 items-center justify-center rounded-full px-5 font-semibold'

/** Passo 4: o que entrou, atalhos, regras aprendidas e desfazer. */
export function Pronto({ done, sourceName, onAgain, onUndo, undoing, wide }: {
  done: ImportDone; sourceName: string; onAgain: () => void; onUndo: () => void; undoing: boolean; wide: boolean
}) {
  const regras = useRegras()
  const save = useSaveRule()
  const { dismiss } = useHomePrefs()
  const toast = useToast()
  const learned = learnedSuggestions(regras.suggestions, done.descriptions).slice(0, 5)
  const d = done

  const c = d.counts
  const changes = d.updated + d.deleted
  const nothing = d.inserted === 0 && changes === 0
  const frase = [
    `${d.inserted} ${d.inserted === 1 ? 'lançamento entrou' : 'lançamentos entraram'} em ${sourceName}`,
    c.existing > 0 ? `${c.existing} já ${c.existing === 1 ? 'estava' : 'estavam'} no app` : '',
    d.updated > 0 ? `${d.updated} ${d.updated === 1 ? 'alteração salva' : 'alterações salvas'}` : '',
    d.deleted > 0 ? `${d.deleted} ${d.deleted === 1 ? 'apagado' : 'apagados'} (sumiu do arquivo)` : '',
    d.skipped > 0 ? `${d.skipped} já ${d.skipped === 1 ? 'existia e foi ignorado' : 'existiam e foram ignorados'}` : '',
  ].filter(Boolean).join(' · ')
  const concluida = (
    <section aria-labelledby="importacao-concluida" className={`${panel} items-center py-8 text-center`}>
      <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-ok-bg text-ok"><Icon name="check" size={28} /></span>
      <h2 id="importacao-concluida" className="text-2xl font-extrabold">{nothing ? 'Importação registrada' : 'Importação concluída'}</h2>
      <p className="text-sm text-muted">{nothing ? `Nada novo neste arquivo: ficou registrado que você conferiu ${sourceName} hoje.` : frase}</p>
      {c.pending > 0 && <p className="text-sm font-semibold text-warn">{c.pending === 1 ? '1 dúvida ficou' : `${c.pending} dúvidas ficaram`} para depois: importe o arquivo de novo quando quiser decidir.</p>}
      <dl className="grid w-full max-w-md grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Novos que entraram" tone="ok">{d.inserted}</Tile>
        <Tile label="Já no app">{c.existing}</Tile>
        <Tile label="Alterados" tone={changes > 0 ? 'warn' : undefined}>{changes}</Tile>
        <Tile label="Dúvidas" tone={c.pending > 0 ? 'warn' : undefined}>{c.doubts}</Tile>
      </dl>
      <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:flex-wrap md:justify-center">
        {d.noCategory > 0 && <Link to={`/lancamentos?aba=revisar&lote=${d.batchId}`} className={`${link} bg-brand text-brand-ink`}>Revisar os {d.noCategory} sem categoria ›</Link>}
        <Link to="/lancamentos" className={`${link} ${d.noCategory > 0 ? 'bg-card2 text-ink' : 'bg-brand text-brand-ink'}`}>Ver lançamentos</Link>
        <Button variant="secondary" onClick={onAgain}>Importar outro arquivo</Button>
      </div>
    </section>
  )

  const aprendi = learned.length > 0 && (
    <Panel id="aprendi" title="Aprendi com esta importação" icon="sparkles">
      <p className="text-sm text-muted">
        {learned.length === 1 ? '1 loja apareceu' : `${learned.length} lojas apareceram`} de novo com a mesma categoria. Quer criar {learned.length === 1 ? 'uma regra' : 'regras'}?
      </p>
      <ul className="flex flex-col divide-y divide-line">
        {learned.map((s) => (
          <li key={s.pattern} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0">“<strong>{s.pattern.toUpperCase()}</strong>” → {labelOf(regras.cats, s.categoryId)}</span>
            <span className="flex gap-1">
              <Button className="px-4" disabled={save.isPending} onClick={() => void save.mutateAsync({ pattern: s.pattern, category_id: s.categoryId, scope: s.scope })
                .then(() => toast({ message: 'Regra criada.' }), () => toast({ message: 'Não foi possível criar a regra.' }))}>
                Criar<span className="sr-only"> regra {s.pattern}</span>
              </Button>
              <Button variant="ghost" className="px-3" onClick={() => dismiss(dismissKeys.suggestion(s.pattern))}>Agora não<span className="sr-only"> {s.pattern}</span></Button>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )

  const desfazer = (d.inserted > 0 || changes > 0) && (
    <Panel id="errou" title="Errou?" icon="x">
      <p className="text-sm text-muted">Dá para desfazer esta importação inteira.{d.inserted > 0 && ` Saem os ${d.inserted} lançamentos que ela trouxe.`}{changes > 0 && ` ${changes === 1 ? 'A alteração volta' : `As ${changes} alterações voltam`} como estava${changes === 1 ? '' : 'm'}.`}</p>
      <Button variant="secondary" className="w-fit" disabled={undoing} onClick={onUndo}>Desfazer esta importação</Button>
    </Panel>
  )

  if (!wide) return <div className="flex min-w-0 flex-col gap-4">{concluida}{aprendi}{desfazer}</div>
  return <TwoCol main={<>{concluida}{aprendi}</>} side={desfazer || <span />} sideLabel="Desfazer esta importação" />
}
