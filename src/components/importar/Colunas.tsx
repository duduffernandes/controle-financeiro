import { useMemo, useState } from 'react'
import { useSaveTemplate } from '../../data/finance'
import { missingRoles, roleOf, rolesFor, ROLE_LABEL, setRole, type ColumnRole } from '../../import/columnRoles'
import { applyCsvTemplate, detectDelimiter, parseCsv, type CsvTemplate } from '../../import/csv'
import type { ParseResult } from '../../import/types'
import { formatDateBR } from '../../lib/dates'
import { Money } from '../Money'
import { TwoCol } from '../layout/TwoCol'
import { Panel, panel } from '../plan/parts'
import { Button, Field, Notice } from '../ui'

export const DEFAULT_TEMPLATE: CsvTemplate = {
  name: '', delimiter: ';', skipRows: 1, dateColumn: 0, dateFormat: 'auto', descriptionColumns: [1],
  amountMode: 'single', amountColumn: 2, debitColumn: 2, creditColumn: 3, invert: false,
}
const select = 'min-h-11 w-full rounded-xl border border-line bg-card px-3 text-base text-ink'
const roleCls = 'min-h-11 rounded-xl border bg-card px-3 text-base'
const letter = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `${i + 1}`)
const DELIM: Record<CsvTemplate['delimiter'], string> = { ';': 'ponto e vírgula', ',': 'vírgula', '\t': 'tabulação' }
const DATE: Record<CsvTemplate['dateFormat'], string> = { auto: 'data automática', dmy: 'DD/MM/AAAA', ymd: 'AAAA-MM-DD' }

/** Passo 2 (só CSV/Excel): ajustes do arquivo, o que é cada coluna, prévia e modelo (só posições). */
export function Colunas({ text, templates, invertDefault, onCancel, onDone, wide }: {
  text: string
  templates: { name: string; config: Record<string, unknown> }[]
  invertDefault: boolean
  onCancel: () => void
  onDone: (parsed: ParseResult) => void
  wide: boolean
}) {
  const saveTemplate = useSaveTemplate()
  const [t, setT] = useState<CsvTemplate>(() => ({ ...DEFAULT_TEMPLATE, delimiter: detectDelimiter(text), invert: invertDefault }))
  const [saveAs, setSaveAs] = useState('')
  const [settings, setSettings] = useState(false)
  const table = useMemo(() => parseCsv(text, t.delimiter), [text, t.delimiter])
  const width = Math.max(0, ...table.slice(0, 20).map((r) => r.length))
  const header = t.skipRows > 0 ? table[t.skipRows - 1] ?? [] : []
  const sample = table.slice(t.skipRows, t.skipRows + 3)
  const cols = Array.from({ length: width }, (_, i) => i)
  const missing = missingRoles(t)
  const preview = useMemo(() => (missing.length ? null : applyCsvTemplate(text, t)), [text, t, missing.length])
  const set = <K extends keyof CsvTemplate>(k: K, v: CsvTemplate[K]) => setT((old) => ({ ...old, [k]: v }))
  const roles = rolesFor(t)

  async function onContinue() {
    if (!preview) return
    if (saveAs.trim()) await saveTemplate.mutateAsync({ name: saveAs.trim().slice(0, 40), config: { ...t, name: saveAs.trim() } }).catch(() => undefined)
    onDone(preview)
  }

  const roleSelect = (i: number, cls = '') => (
    <select aria-label={`O que é a coluna ${letter(i)}`} value={roleOf(t, i)} onChange={(e) => setT((old) => setRole(old, i, e.target.value as ColumnRole))}
      className={`${roleCls} ${roleOf(t, i) === 'skip' ? 'border-line text-muted' : 'border-brand font-semibold text-brand'} ${cls}`}>
      {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
    </select>
  )

  const ajustes = (
    <section aria-labelledby="ajustes-arquivo" className={panel}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="ajustes-arquivo" className="text-base font-bold">Ajustes do arquivo</h2>
        {!wide && <button type="button" aria-expanded={settings} onClick={() => setSettings(!settings)} className="min-h-11 text-sm font-semibold text-brand">{settings ? 'pronto' : 'mudar ›'}</button>}
      </div>
      {!wide && !settings ? (
        <p className="text-sm text-muted">{DELIM[t.delimiter]} · {DATE[t.dateFormat]} · pula {t.skipRows} {t.skipRows === 1 ? 'linha' : 'linhas'}{t.invert ? ' · sinal invertido' : ''}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1"><span className="text-sm font-medium">Separador</span>
            <select className={select} value={t.delimiter} onChange={(e) => set('delimiter', e.target.value as CsvTemplate['delimiter'])}>
              <option value=";">Ponto e vírgula (;)</option><option value=",">Vírgula (,)</option><option value={'\t'}>Tabulação</option>
            </select>
          </label>
          <label className="flex flex-col gap-1"><span className="text-sm font-medium">Formato da data</span>
            <select className={select} value={t.dateFormat} onChange={(e) => set('dateFormat', e.target.value as CsvTemplate['dateFormat'])}>
              <option value="auto">Automático</option><option value="dmy">DD/MM/AAAA</option><option value="ymd">AAAA-MM-DD</option>
            </select>
          </label>
          <label className="flex flex-col gap-1"><span className="text-sm font-medium">Valor</span>
            <select className={select} value={t.amountMode} onChange={(e) => set('amountMode', e.target.value as CsvTemplate['amountMode'])}>
              <option value="single">Uma coluna (− = saída)</option><option value="split">Débito e crédito separados</option>
            </select>
          </label>
          <Field label="Linhas de cabeçalho para pular" type="number" min={0} max={20} value={t.skipRows}
            onChange={(e) => set('skipRows', Math.max(0, Math.min(20, Number(e.target.value) || 0)))} />
          <label className="flex min-h-11 items-center gap-2 sm:col-span-2">
            <input type="checkbox" className="size-5" checked={t.invert} onChange={(e) => set('invert', e.target.checked)} />
            Inverter sinal (compras vêm positivas, como em faturas)
          </label>
        </div>
      )}
    </section>
  )

  const colunas = wide ? (
    <section aria-label="O que é cada coluna?" className={`${panel} p-0 md:p-0`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr>{cols.map((i) => <th key={i} scope="col" className="p-3 text-left font-normal">{roleSelect(i, 'w-full min-w-36')}</th>)}</tr>
            <tr className="border-b border-line bg-card2 text-xs text-muted">
              {cols.map((i) => <th key={i} scope="col" className="px-3 py-2 text-left font-semibold">Coluna {letter(i)}{header[i] ? ` · ${header[i].slice(0, 20)}` : ''}</th>)}
            </tr>
          </thead>
          <tbody>
            {sample.map((row, r) => (
              <tr key={r} className="border-b border-line last:border-0">
                {cols.map((i) => <td key={i} className={`max-w-56 truncate px-3 py-3 ${roleOf(t, i) === 'skip' ? 'text-muted' : ''}`}>{row[i] ?? ''}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  ) : (
    <Panel id="cada-coluna" title="O que é cada coluna?">
      <ul className="flex flex-col divide-y divide-line">
        {cols.map((i) => (
          <li key={i} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Coluna {letter(i)}{header[i] ? ` · ${header[i].slice(0, 16)}` : ''}</span>
              <span className="block truncate text-xs text-muted">Ex.: {sample[0]?.[i] ?? '—'}</span>
            </span>
            {roleSelect(i, 'w-40 shrink-0')}
          </li>
        ))}
      </ul>
    </Panel>
  )

  const comoFica = (
    <Panel id="como-vai-ficar" title="Como vai ficar" icon="eye" note="Muda na hora">
      {missing.length > 0 ? <Notice tone="warn">Falta escolher a coluna de {missing.join(' e ')}.</Notice> : preview && (
        <>
          <p className="text-sm text-muted">{preview.rows.length} {preview.rows.length === 1 ? 'linha lida' : 'linhas lidas'}{preview.unreadable.length > 0 && `, ${preview.unreadable.length} não lida(s)`}</p>
          <ul className="flex flex-col divide-y divide-line">
            {preview.rows.slice(0, wide ? 5 : 3).map((r) => (
              <li key={r.line} className="flex items-center gap-3 py-2">
                <span className="num w-12 shrink-0 font-bold">{formatDateBR(r.date).slice(0, 5)}</span>
                <span className="min-w-0 flex-1 truncate">{r.description}</span>
                <Money cents={r.signedCents} signed className={`shrink-0 font-bold ${r.signedCents > 0 ? 'text-ok' : ''}`} />
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  )

  const modelo = (
    <Panel id="modelo" title="Modelo" icon="receipt">
      {templates.length > 0 && (
        <label className="flex flex-col gap-1"><span className="text-sm font-medium">Usar um modelo salvo</span>
          <select className={select} defaultValue="" onChange={(e) => {
            const found = templates.find((x) => x.name === e.target.value)
            if (found) setT({ ...DEFAULT_TEMPLATE, ...(found.config as Partial<CsvTemplate>) })
          }}>
            <option value="">—</option>
            {templates.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
          </select>
        </label>
      )}
      <Field label="Salvar como modelo (opcional)" placeholder="Ex.: Banco X - conta" value={saveAs} maxLength={40}
        onChange={(e) => setSaveAs(e.target.value)} hint="Guarda só a posição das colunas, nenhum valor. Da próxima vez é só escolher." />
    </Panel>
  )
  const acoes = (
    <div className="flex flex-col gap-2">
      <Button onClick={() => void onContinue()} disabled={!preview || preview.rows.length === 0}>Continuar ›</Button>
      <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
    </div>
  )

  if (!wide) return <div className="flex min-w-0 flex-col gap-4">{ajustes}{colunas}{comoFica}{modelo}{acoes}</div>
  return <TwoCol main={<>{ajustes}{colunas}{comoFica}</>} side={<>{modelo}{acoes}</>} sideLabel="Modelo e continuar" />
}
