import { Link } from 'react-router'
import { batchBadges, lastImportText, type HistoryBatch } from '../../domain/importHistory'
import { Badge } from '../plan/parts'

/** "Última importação: dd/mm (há N dias) · N novos · até dd/mm" + selo Em dia / Importar a fatura nova / Importar o extrato. */
export function UltimaImportacao({ batch, today, behind, kind }: { batch: HistoryBatch | null; today: string; behind: boolean; kind: 'card' | 'account' }) {
  if (!batch) return <p className="text-xs text-muted">Nenhum{kind === 'card' ? 'a fatura importada' : ' extrato importado'} ainda.</p>
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <span>{lastImportText(batch, today)}</span>
      {behind
        ? <Link to="/importar" className="inline-flex min-h-11 items-center"><Badge tone="warn">{kind === 'card' ? 'Importar a fatura nova' : 'Importar o extrato'} ›</Badge></Link>
        : <Badge tone="ok">Em dia</Badge>}
    </p>
  )
}

/** Selos de uma importação: "4 novos", "2 alterados", "1 dúvida pendente", "0 novos · 41 no app". */
export function SelosImportacao({ batch }: { batch: HistoryBatch }) {
  return <span className="inline-flex flex-wrap gap-1">{batchBadges(batch).map((x) => <Badge key={x.text} tone={x.tone}>{x.text}</Badge>)}</span>
}
