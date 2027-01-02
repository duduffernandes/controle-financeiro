import type { HistoryBatch } from '../../domain/importHistory'
import { SelosImportacao } from './UltimaImportacao'
import { useState, type DragEvent } from 'react'
import { Link } from 'react-router'
import type { ImportReminder } from '../../domain/importReminders'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { Icon } from '../icons'
import { TwoCol } from '../layout/TwoCol'
import { Panel, panel } from '../plan/parts'
import { Button, Vazio } from '../ui'

export interface Origem { value: string; kind: 'account' | 'card'; name: string; last4: string | null; hint: string; id: string }
export interface Anterior { id: string; name: string; date: string; format: string; fileName: string | null; batch: HistoryBatch }

const ACCEPT = '.ofx,.OFX,.csv,.CSV,.txt,.pdf,.PDF,.xlsx,.XLSX'
const daysSince = (iso: string) => Math.round((Date.parse(`${todayInSaoPaulo()}T12:00:00Z`) - Date.parse(`${iso}T12:00:00Z`)) / 86_400_000)

/** Passo 1: escolher o arquivo e dizer de onde ele é. Ao lado: o que está para importar e as importações anteriores. */
export function Arquivo({ origens, value, onSource, onFile, busy, pending, reminders, anteriores, onUndo, undoing, wide }: {
  origens: Origem[]
  value: string
  onSource: (value: string) => void
  onFile: (file: File) => void
  busy: boolean
  pending: string | null
  reminders: ImportReminder[]
  anteriores: Anterior[]
  onUndo: (id: string) => void
  undoing: boolean
  wide: boolean
}) {
  const [over, setOver] = useState(false)
  const [all, setAll] = useState(false)
  const shown = wide || all ? origens : origens.slice(0, 4)
  const valueOf = (r: ImportReminder) => origens.find((o) => o.kind === r.kind && r.key.includes(o.id))?.value ?? ''

  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    const file = e.dataTransfer.files[0]
    if (file) onFile(file)
  }

  const paraImportar = (
    <Panel id="para-importar" title="Para importar" icon="bell">
      {reminders.length === 0 ? <p className="text-sm text-muted">Tudo em dia: nenhum extrato atrasado nem fatura fechada esperando.</p> : (
        <ul className="flex flex-col gap-2">
          {reminders.map((r) => (
            <li key={r.key}>
              <button type="button" onClick={() => onSource(valueOf(r))}
                className={`flex min-h-11 w-full items-start gap-2 rounded-2xl px-3 py-2 text-left text-sm ${r.kind === 'account' ? 'bg-warn-bg' : 'bg-card2'}`}>
                <Icon name={r.kind === 'account' ? 'risk' : 'card'} size={16} className={`mt-0.5 shrink-0 ${r.kind === 'account' ? 'text-warn' : 'text-brand'}`} />
                <span>{r.kind === 'account'
                  ? `${r.name}: ${daysSince(r.since)} dias sem extrato`
                  : `${r.name} fechou em ${formatDateBR(r.since).slice(0, 5)}: fatura pronta para importar`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )

  const historico = (
    <Panel id="importacoes-anteriores" title="Importações anteriores" icon="calendar">
      {anteriores.length === 0 ? <Vazio icon="upload">Nenhuma importação ainda.</Vazio> : (
        <ul className="flex flex-col divide-y divide-line">
          {anteriores.slice(0, wide ? 8 : 5).map((b) => (
            <li key={b.id} className="flex items-start justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{b.name}</span>
                <span className="block break-all text-xs text-muted">{formatDateBR(todayInSaoPaulo(new Date(b.date))).slice(0, 5)} · {b.fileName ?? b.format.toUpperCase()}</span>
                <span className="mt-1 block"><SelosImportacao batch={b.batch} /></span>
              </span>
              <Button variant="ghost" className="shrink-0 px-3 text-brand" disabled={undoing} onClick={() => onUndo(b.id)}>
                Desfazer<span className="sr-only"> a importação de {b.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )

  const main = (
    <>
      <div onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}
        className={`flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed bg-card px-4 py-8 text-center md:py-12 ${over ? 'border-brand bg-card2' : 'border-line'}`}>
        <Icon name="upload" size={32} className="text-ink" />
        {wide && <p className="text-lg font-bold">Arraste o arquivo aqui <span className="block text-sm font-normal text-muted">ou</span></p>}
        <label className={`relative inline-flex min-h-11 cursor-pointer items-center rounded-full bg-brand px-5 font-semibold text-brand-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand ${busy ? 'pointer-events-none opacity-60' : ''}`}>
          {busy ? 'Lendo…' : wide ? 'Escolher arquivo OFX, CSV, PDF ou Excel' : 'Escolher arquivo'}
          <input type="file" accept={ACCEPT} className="sr-only" disabled={busy} aria-label="Escolher arquivo OFX, CSV, PDF ou Excel"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
        </label>
        <p className="max-w-lg text-sm text-muted">
          {!wide && 'OFX, CSV, PDF ou Excel. '}O arquivo é lido aqui {wide ? 'no navegador' : 'no celular'} e não é enviado nem guardado. Só os lançamentos vão para o banco.
        </p>
        {pending && <p role="status" className="rounded-2xl bg-warn-bg px-3 py-2 text-sm font-semibold text-warn">“{pending}” está pronto: agora diga de onde ele é.</p>}
      </div>

      <section aria-labelledby="de-onde" className={panel}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="de-onde" className="text-base font-bold">De onde é o arquivo?</h2>
          <span className="text-xs text-muted">O app tenta descobrir sozinho</span>
        </div>
        {origens.length === 0 ? (
          <p className="text-sm">Cadastre primeiro uma conta ou cartão em <Link className="font-semibold text-brand underline" to="/contas?editar=nova-conta">Contas e cartões</Link>.</p>
        ) : (
          <div role="radiogroup" aria-labelledby="de-onde" className="grid grid-cols-2 gap-2 lg:grid-cols-3">
            {shown.map((o) => (
              <button key={o.value} type="button" role="radio" aria-checked={value === o.value} aria-describedby={`hint-${o.id}`} onClick={() => onSource(o.value)}
                className={`flex min-h-14 min-w-0 flex-col items-start rounded-2xl border-2 px-3 py-2 text-left ${value === o.value ? 'border-brand bg-card2' : 'border-line bg-card'}`}>
                <span className="flex min-w-0 max-w-full items-center gap-1.5 font-semibold">
                  <Icon name={o.kind === 'account' ? 'bank' : 'card'} size={16} className="shrink-0 text-muted" />
                  <span className="min-w-0 break-words">{o.name}{o.last4 && <> <span aria-hidden="true">•••</span>{o.last4}</>}</span>
                </span>
                <span id={`hint-${o.id}`} className="text-xs text-muted">{o.hint}</span>
              </button>
            ))}
            {(wide || all || origens.length <= 4) && (
              <Link to="/contas?editar=nova-conta" className="flex min-h-14 flex-col items-start justify-center rounded-2xl border-2 border-line bg-card px-3 py-2">
                <span className="font-semibold">+ Outra conta</span><span className="text-xs text-muted">Cadastrar agora</span>
              </Link>
            )}
          </div>
        )}
        {!wide && !all && origens.length > 4 && (
          <button type="button" onClick={() => setAll(true)} className="min-h-11 w-fit text-sm font-semibold text-brand">Ver todas ({origens.length}) ›</button>
        )}
      </section>
      <p className="text-sm text-muted">
        Prefira <strong className="text-ink">OFX</strong>: quase todos os bancos oferecem em “Extrato” → “Exportar”. Do Itaú também servem a fatura
        em PDF, a fatura aberta em Excel e o extrato em PDF. Reimportar o mesmo arquivo ou um período repetido não duplica nada.
      </p>
    </>
  )

  if (!wide) return <div className="flex min-w-0 flex-col gap-4">{reminders.length > 0 && paraImportar}{main}{historico}</div>
  return <TwoCol main={main} side={<>{paraImportar}{historico}</>} sideLabel="Para importar e importações anteriores" />
}
