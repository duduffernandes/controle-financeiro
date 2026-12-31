import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { CategoryOptions } from '../components/CategorySelect'
import { Link } from 'react-router'
import {
  toTx, useAccounts, useCards, useCategories, useCategoryRules, useImportBatches, useImportTemplates,
  useMarkRulesUsed, useRunImport, useSaveRule, useSaveTemplate, useTransactions, useUndoImport, useUpdateAccountReference, useUpdateLimit,
  type AccountRow, type CardRow, type Category,
} from '../data/finance'
import { useViewer } from '../data/viewer'
import { currentBalance } from '../domain/rules'
import { merchantKey } from '../domain/suggest'
import { decodeText } from '../import/decode'
import { parseOfx } from '../import/ofx'
import { isItauInvoice, parseItauPdf } from '../import/itauPdf'
import { isItauStatement, parseItauStatement } from '../import/itauExtratoPdf'
import { isItauXlsx, parseItauXlsx } from '../import/itauXlsx'
import { pdfItems, PdfPasswordError, toLines } from '../import/pdfText'
import { readXlsx } from '../import/xlsx'
import { cardInvoices } from '../domain/planning'
import { todayInSaoPaulo } from '../lib/dates'
import { applyCsvTemplate, detectDelimiter, parseCsv, type CsvTemplate } from '../import/csv'
import { classifyRows, fingerprints } from '../import/dedupe'
import { detectInstallment } from '../import/installments'
import { applyRules, type ImportKind } from '../import/classify'
import { ruleUses } from '../domain/ruleInsights'
import { buildPlan, buildReviewRows, existingForSource, sourceKey, type ReviewRow, type Source, type StoredTx } from '../import/plan'
import type { ParseResult } from '../import/types'
import { formatDateBR } from '../lib/dates'
import { KIND_LABEL } from '../lib/labels'
import { Money } from '../components/Money'
import { Button, Field, Notice, Section } from '../components/ui'
import { useToast } from '../components/Toast'

const MAX_BYTES = 5 * 1024 * 1024

const DEFAULT_TEMPLATE: CsvTemplate = {
  name: '', delimiter: ';', skipRows: 1, dateColumn: 0, dateFormat: 'auto', descriptionColumns: [1],
  amountMode: 'single', amountColumn: 2, debitColumn: 2, creditColumn: 3, invert: false,
}

const selectClass = 'min-h-11 w-full rounded-lg border border-line bg-card px-3 text-base text-ink'

type Step =
  | { kind: 'choose' }
  | { kind: 'csv'; text: string; fileName: string }
  | { kind: 'review'; parsed: ParseResult; rows: ReviewRow[]; fileName: string }
  | { kind: 'done'; batchId: string; inserted: number; skipped: number; linked: number }

function parseSource(value: string): Source | null {
  const [type, id] = value.split(':')
  if (!id || (type !== 'account' && type !== 'card')) return null
  return { type, id }
}

export function Importar() {
  const { meId } = useViewer()
  const accounts = useAccounts(meId)
  const cards = useCards(meId)
  const categories = useCategories()
  const txs = useTransactions(meId)
  const rules = useCategoryRules(meId)
  const batches = useImportBatches(meId)
  const templates = useImportTemplates(meId)
  const undo = useUndoImport()
  const toast = useToast()

  const [step, setStep] = useState<Step>({ kind: 'choose' })
  const [sourceValue, setSourceValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** PDF com senha: o arquivo fica só em memória até a pessoa digitar a senha (que também não é guardada) */
  const [locked, setLocked] = useState<{ data: Uint8Array; fileName: string; wrong: boolean } | null>(null)
  const [password, setPassword] = useState('')

  const activeAccounts = (accounts.data ?? []).filter((a) => !a.archived)
  const activeCards = (cards.data ?? []).filter((c) => !c.archived)
  const source = parseSource(sourceValue)
  const sourceName = (s: Source | null) => {
    if (!s) return ''
    const item = s.type === 'account' ? activeAccounts.find((a) => a.id === s.id) : activeCards.find((c) => c.id === s.id)
    return item ? `${item.nickname} (${item.institution})` : ''
  }

  async function prepareReview(parsed: ParseResult, fileName: string) {
    if (!source || !meId) return
    const stored: StoredTx[] = (txs.data ?? []).map((r) => ({
      ...toTx(r), fingerprint: r.fingerprint, externalId: r.external_id, importBatchId: r.import_batch_id,
    }))
    const batchSource = new Map((batches.data ?? []).map((b) => [b.id, b.account_id ? `account:${b.account_id}` : `card:${b.card_id ?? ''}`]))
    const fps = await fingerprints(parsed.rows, sourceKey(source))
    const statuses = classifyRows(parsed.rows, fps, existingForSource(stored, source, batchSource),
      parsed.rows.map((r) => r.installment ?? detectInstallment(r.description)))
    const today = todayInSaoPaulo()
    const paidFromSource = source.type === 'account' ? activeCards.filter((c) => c.payment_account_id === source.id) : []
    const openInvoices = paidFromSource.flatMap((c) => cardInvoices(stored, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }, today)
      .filter((inv) => inv.state === 'open' || inv.state === 'closed').map((inv) => ({ cardId: c.id, amountCents: inv.total - inv.paid })))
    const card = source.type === 'card' ? activeCards.find((c) => c.id === source.id) : undefined
    const rows = buildReviewRows({
      rows: parsed.rows, fingerprints: fps, statuses, source,
      rules: (rules.data ?? []).map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope })),
      history: stored,
      categories: categories.data ?? [],
      cardsPaidFromSource: paidFromSource.map((c) => c.id),
      openInvoices,
      cardPaymentAccountId: card?.payment_account_id ?? null,
    })
    setStep({ kind: 'review', parsed, rows, fileName })
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    setError(null)
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!source) return setError('Escolha primeiro a conta ou o cartão.')
    if (file.size > MAX_BYTES) return setError('Arquivo grande demais (máximo 5 MB).')
    setBusy(true)
    try {
      // Lido só aqui no aparelho. O arquivo não é enviado nem guardado.
      const data = new Uint8Array(await file.arrayBuffer())
      if (/\.pdf$/i.test(file.name)) await readPdf(data, file.name)
      else if (/\.xlsx$/i.test(file.name)) {
        const grid = readXlsx(data)
        if (!isItauXlsx(grid)) setError('Ainda não sei ler esta planilha. Por enquanto: fatura aberta do Itaú. Use OFX ou CSV.')
        else await checkAndReview(parseItauXlsx(grid), file.name)
      } else {
        const { text } = decodeText(data)
        if (/<OFX>/i.test(text)) await checkAndReview(parseOfx(text), file.name)
        else setStep({ kind: 'csv', text, fileName: file.name })
      }
    } catch {
      setError('Não consegui ler o arquivo. Confira se é OFX, CSV, PDF ou Excel do banco.')
    } finally {
      setBusy(false)
    }
  }

  /** Confere se o arquivo é da origem escolhida (conta x cartão, final do cartão) antes da revisão. */
  async function checkAndReview(parsed: ParseResult, fileName: string) {
    if (!source) return
    // Como antes: o aviso aparece, mas a revisão abre (a pessoa decide).
    if (parsed.statementType === 'card' && source.type === 'account') {
      setError('Este arquivo parece ser de cartão de crédito, mas você escolheu uma conta. Confira a origem.')
    } else if (parsed.statementType === 'bank' && source.type === 'card') {
      setError('Este arquivo parece ser de conta corrente, mas você escolheu um cartão. Confira a origem.')
    }
    const chosen = source.type === 'card' ? activeCards.find((c) => c.id === source.id) : undefined
    const fileLast4 = parsed.card?.last4
    if (chosen?.last4 && fileLast4 && chosen.last4 !== fileLast4) {
      return setError(`Esta fatura é do cartão final ${fileLast4}, mas você escolheu o final ${chosen.last4}. Confira a origem.`)
    }
    await prepareReview(parsed, fileName)
  }

  async function readPdf(data: Uint8Array, fileName: string, pass?: string) {
    try {
      const pages = await pdfItems(data.slice(), pass)
      setLocked(null)
      setPassword('')
      const single = toLines(pages, 1)
      if (isItauStatement(single)) return await checkAndReview(parseItauStatement(single), fileName)
      const two = toLines(pages, 2)
      if (isItauInvoice(two)) return await checkAndReview(parseItauPdf(two), fileName)
      setError('Ainda não sei ler este PDF. Por enquanto: fatura do cartão e extrato da conta do Itaú. Use OFX ou CSV, ou mande um modelo para ajustarmos.')
    } catch (e) {
      if (e instanceof PdfPasswordError) return setLocked({ data, fileName, wrong: e.wrongPassword })
      throw e
    }
  }

  async function onPassword(e: FormEvent) {
    e.preventDefault()
    if (!locked) return
    setError(null)
    setBusy(true)
    try {
      await readPdf(locked.data, locked.fileName, password)
    } catch {
      setError('Não consegui ler o PDF.')
    } finally {
      setBusy(false)
    }
  }

  async function onUndo(batchId: string) {
    if (!window.confirm('Desfazer esta importação? Todos os lançamentos que ela criou serão apagados.')) return
    try {
      await undo.mutateAsync(batchId)
      toast({ message: 'Importação desfeita.' })
      if (step.kind === 'done' && step.batchId === batchId) setStep({ kind: 'choose' })
    } catch {
      toast({ message: 'Não foi possível desfazer.' })
    }
  }

  const loading = accounts.isPending || cards.isPending || txs.isPending || batches.isPending

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-extrabold tracking-tight">Importar arquivo</h1>
        <p className="text-sm text-muted">
          O arquivo é lido só neste aparelho. Ele não é enviado nem guardado: ficam apenas os lançamentos que você confirmar.
        </p>
      </header>

      {error && <Notice tone="warn">{error}</Notice>}

      {step.kind === 'choose' && (
        <div className="flex flex-col gap-4">
          {loading ? <p>Carregando…</p> : activeAccounts.length + activeCards.length === 0 ? (
            <Notice>Cadastre primeiro uma conta ou cartão em <Link className="underline" to="/contas">Contas e cartões</Link>.</Notice>
          ) : (
            <>
              <label className="flex flex-col gap-1">
                <span className="text-sm font-medium">De onde é o arquivo?</span>
                <select className={selectClass} value={sourceValue} onChange={(e) => setSourceValue(e.target.value)}>
                  <option value="">Escolha…</option>
                  {activeAccounts.length > 0 && (
                    <optgroup label="Contas">
                      {activeAccounts.map((a) => <option key={a.id} value={`account:${a.id}`}>{a.nickname} ({a.institution})</option>)}
                    </optgroup>
                  )}
                  {activeCards.length > 0 && (
                    <optgroup label="Cartões">
                      {activeCards.map((c) => <option key={c.id} value={`card:${c.id}`}>{c.nickname} ({c.institution})</option>)}
                    </optgroup>
                  )}
                </select>
              </label>
              <label className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-dashed border-line bg-card px-4 py-6 text-center font-medium ${!source || busy ? 'pointer-events-none opacity-50' : ''}`}>
                {busy ? 'Lendo…' : 'Escolher arquivo (OFX, CSV, PDF ou Excel)'}
                <input type="file" accept=".ofx,.OFX,.csv,.CSV,.txt,.pdf,.PDF,.xlsx,.XLSX" className="sr-only" disabled={!source || busy} onChange={onFile} aria-label="Escolher arquivo OFX, CSV, PDF ou Excel" />
              </label>
              {locked && (
                <form onSubmit={(e) => void onPassword(e)} className="flex flex-col gap-2 rounded-3xl bg-card p-4 shadow-[var(--shadow-soft)]">
                  <label className="flex flex-col gap-1">
                    <span className="text-sm font-medium">{locked.wrong ? 'Senha incorreta. Tente de novo:' : 'Este PDF tem senha. Digite a senha do arquivo:'}</span>
                    <input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)}
                      className="min-h-11 rounded-xl border border-line bg-card px-3 text-base" />
                  </label>
                  <p className="text-sm text-muted">A senha é usada só agora, neste aparelho, e não fica guardada.</p>
                  <div className="flex gap-2">
                    <Button type="submit" disabled={busy || !password}>Abrir PDF</Button>
                    <Button type="button" variant="secondary" onClick={() => { setLocked(null); setPassword('') }}>Cancelar</Button>
                  </div>
                </form>
              )}
              <p className="text-sm text-muted">
                Prefira <strong>OFX</strong>: quase todos os bancos oferecem em “Extrato” → “Exportar”/“Salvar como”. Do Itaú, também
                servem a fatura do cartão em PDF, a fatura aberta em Excel e o extrato da conta em PDF. Reimportar o mesmo arquivo, um
                período repetido ou a mesma fatura em outro formato não duplica nada.
              </p>
            </>
          )}
        </div>
      )}

      {step.kind === 'csv' && (
        <CsvMapper
          text={step.text}
          templates={(templates.data ?? []).map((t) => ({ name: t.name, config: t.config }))}
          invertDefault={source?.type === 'card'}
          onCancel={() => setStep({ kind: 'choose' })}
          onDone={(parsed) => void prepareReview(parsed, step.fileName)}
        />
      )}

      {step.kind === 'review' && source && (
        <Review
          key={step.fileName}
          parsed={step.parsed}
          initialRows={step.rows}
          source={source}
          sourceLabel={sourceName(source)}
          account={source.type === 'account' ? activeAccounts.find((a) => a.id === source.id) ?? null : null}
          accounts={activeAccounts}
          cards={activeCards}
          categories={categories.data ?? []}
          stored={(txs.data ?? []).map(toTx)}
          onCancel={() => setStep({ kind: 'choose' })}
          onDone={(r) => {
            setStep({ kind: 'done', ...r })
            setError(null)
          }}
        />
      )}

      {step.kind === 'done' && (
        <div className="flex flex-col gap-3">
          <Notice tone="ok">
            <p className="font-medium">Importação concluída.</p>
            <p>{step.inserted} lançamento(s) novo(s){step.linked > 0 ? `, ${step.linked} conferido(s) com lançamentos que você já tinha` : ''}{step.skipped > 0 ? `, ${step.skipped} já existia(m) e foi(ram) ignorado(s)` : ''}.</p>
          </Notice>
          <div className="flex flex-wrap gap-2">
            <Link to="/lancamentos?revisar=1" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-medium text-brand-ink">Ver lançamentos a revisar</Link>
            <Button variant="secondary" onClick={() => setStep({ kind: 'choose' })}>Importar outro arquivo</Button>
            {step.inserted > 0 && <Button variant="ghost" onClick={() => void onUndo(step.batchId)}>Desfazer esta importação</Button>}
          </div>
        </div>
      )}

      <Section title="Importações anteriores" id="historico">
        {(batches.data ?? []).length === 0 ? <p className="text-sm text-muted">Nenhuma ainda.</p> : (
          <ul className="flex flex-col divide-y divide-line">
            {(batches.data ?? []).slice(0, 20).map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-sm">
                  <span className="font-medium">{sourceName(b.account_id ? { type: 'account', id: b.account_id } : { type: 'card', id: b.card_id ?? '' }) || 'Conta arquivada'}</span>
                  {' · '}{b.format.toUpperCase()} · {b.row_count} lançamento(s)
                  {b.period_start && b.period_end && <> · {formatDateBR(b.period_start)} a {formatDateBR(b.period_end)}</>}
                  <span className="block text-muted">importado em {new Date(b.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</span>
                </span>
                <Button variant="secondary" onClick={() => void onUndo(b.id)} disabled={undo.isPending}>Desfazer</Button>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}

// ----------------------------------------------------------------------------
// CSV: a pessoa diz o que é cada coluna (e pode salvar como modelo)
// ----------------------------------------------------------------------------
function CsvMapper({ text, templates, invertDefault, onCancel, onDone }: {
  text: string
  templates: { name: string; config: Record<string, unknown> }[]
  invertDefault: boolean
  onCancel: () => void
  onDone: (parsed: ParseResult) => void
}) {
  const saveTemplate = useSaveTemplate()
  const [t, setT] = useState<CsvTemplate>(() => ({ ...DEFAULT_TEMPLATE, delimiter: detectDelimiter(text), invert: invertDefault }))
  const [saveAs, setSaveAs] = useState('')
  const table = useMemo(() => parseCsv(text, t.delimiter), [text, t.delimiter])
  const width = Math.max(0, ...table.slice(0, 20).map((r) => r.length))
  const header = table[0] ?? []
  const columns = Array.from({ length: width }, (_, i) => ({ i, label: `Coluna ${i + 1}${header[i] ? `: ${header[i].slice(0, 24)}` : ''}` }))
  const preview = useMemo(() => applyCsvTemplate(text, t), [text, t])
  const set = <K extends keyof CsvTemplate>(k: K, v: CsvTemplate[K]) => setT((old) => ({ ...old, [k]: v }))

  const colSelect = (label: string, value: number, onChange: (v: number) => void) => (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <select className={selectClass} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {columns.map((c) => <option key={c.i} value={c.i}>{c.label}</option>)}
      </select>
    </label>
  )

  async function onContinue() {
    if (saveAs.trim()) {
      await saveTemplate.mutateAsync({ name: saveAs.trim().slice(0, 40), config: { ...t, name: saveAs.trim() } }).catch(() => undefined)
    }
    onDone(preview)
  }

  return (
    <div className="flex flex-col gap-4">
      <p>Diga o que é cada coluna. Os exemplos abaixo mudam na hora.</p>
      {templates.length > 0 && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Usar um modelo salvo</span>
          <select className={selectClass} defaultValue="" onChange={(e) => {
            const found = templates.find((x) => x.name === e.target.value)
            if (found) setT({ ...DEFAULT_TEMPLATE, ...(found.config as Partial<CsvTemplate>) })
          }}>
            <option value="">—</option>
            {templates.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
          </select>
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Separador</span>
          <select className={selectClass} value={t.delimiter} onChange={(e) => set('delimiter', e.target.value as CsvTemplate['delimiter'])}>
            <option value=";">Ponto e vírgula (;)</option>
            <option value=",">Vírgula (,)</option>
            <option value={'\t'}>Tabulação</option>
          </select>
        </label>
        <Field label="Linhas de cabeçalho para pular" type="number" min={0} max={20} value={t.skipRows}
          onChange={(e) => set('skipRows', Math.max(0, Math.min(20, Number(e.target.value) || 0)))} />
        {colSelect('Data', t.dateColumn, (v) => set('dateColumn', v))}
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Formato da data</span>
          <select className={selectClass} value={t.dateFormat} onChange={(e) => set('dateFormat', e.target.value as CsvTemplate['dateFormat'])}>
            <option value="auto">Automático</option>
            <option value="dmy">dia/mês/ano</option>
            <option value="ymd">ano-mês-dia</option>
          </select>
        </label>
        {colSelect('Descrição', t.descriptionColumns[0] ?? 0, (v) => set('descriptionColumns', [v]))}
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Valor</span>
          <select className={selectClass} value={t.amountMode} onChange={(e) => set('amountMode', e.target.value as CsvTemplate['amountMode'])}>
            <option value="single">Uma coluna (negativo = saída)</option>
            <option value="split">Colunas separadas de débito e crédito</option>
          </select>
        </label>
        {t.amountMode === 'single'
          ? colSelect('Coluna do valor', t.amountColumn, (v) => set('amountColumn', v))
          : <>
              {colSelect('Coluna de débito (saída)', t.debitColumn, (v) => set('debitColumn', v))}
              {colSelect('Coluna de crédito (entrada)', t.creditColumn, (v) => set('creditColumn', v))}
            </>}
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5" checked={t.invert} onChange={(e) => set('invert', e.target.checked)} />
          Inverter sinal (compras vêm positivas, como em faturas)
        </label>
      </div>

      <div className="rounded-3xl bg-card shadow-[var(--shadow-soft)] p-3">
        <p className="mb-2 text-sm font-medium">Prévia: {preview.rows.length} linha(s) lida(s){preview.unreadable.length > 0 && `, ${preview.unreadable.length} não lida(s)`}</p>
        <ul className="flex flex-col gap-1 text-sm">
          {preview.rows.slice(0, 5).map((r) => (
            <li key={r.line} className="flex justify-between gap-2">
              <span className="min-w-0 truncate">{formatDateBR(r.date)} · {r.description}</span>
              <Money cents={r.signedCents} signed />
            </li>
          ))}
        </ul>
      </div>

      <Field label="Salvar como modelo (opcional)" placeholder="Ex.: Banco X - conta" value={saveAs} maxLength={40}
        onChange={(e) => setSaveAs(e.target.value)} hint="Guarda só a posição das colunas, nenhum valor." />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void onContinue()} disabled={preview.rows.length === 0}>Continuar</Button>
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
      </div>
    </div>
  )
}

// ----------------------------------------------------------------------------
// Revisão: tudo que vai entrar, o que já existia e o que não foi lido
// ----------------------------------------------------------------------------
const ACCOUNT_KINDS: ImportKind[] = ['expense', 'income', 'refund', 'transfer', 'card_payment', 'settlement', 'ignore']
const CARD_KINDS: ImportKind[] = ['expense', 'refund', 'card_payment', 'ignore']
const kindLabel = (k: ImportKind) => (k === 'ignore' ? 'Ignorar' : KIND_LABEL[k])

type Filter = 'all' | 'new' | 'duplicate' | 'nocat'

function Review({ parsed, initialRows, source, sourceLabel, account, accounts, cards, categories, stored, onCancel, onDone }: {
  parsed: ParseResult
  initialRows: ReviewRow[]
  source: Source
  sourceLabel: string
  account: AccountRow | null
  accounts: AccountRow[]
  cards: CardRow[]
  categories: Category[]
  stored: ReturnType<typeof toTx>[]
  onCancel: () => void
  onDone: (r: { batchId: string; inserted: number; skipped: number; linked: number }) => void
}) {
  const run = useRunImport()
  const markUsed = useMarkRulesUsed()
  const rules = useCategoryRules(useViewer().meId)
  const saveRule = useSaveRule()
  const updateRef = useUpdateAccountReference()
  const updateLimit = useUpdateLimit()
  // Limite que o arquivo informa (fatura: limite total de crédito; extrato: limite da conta)
  const fileLimit = source.type === 'card' ? parsed.card?.creditLimitCents ?? null : parsed.accountLimitCents ?? null
  const savedLimit = source.type === 'card' ? cards.find((c) => c.id === source.id)?.credit_limit_cents ?? null : account?.overdraft_limit_cents ?? null
  const [useLimit, setUseLimit] = useState(true)
  const [rows, setRows] = useState(initialRows)
  const [touched, setTouched] = useState<Set<number>>(() => new Set())
  const [remember, setRemember] = useState<Set<number>>(() => new Set())
  const [filter, setFilter] = useState<Filter>('all')
  const [selected, setSelected] = useState<Set<number>>(() => new Set())
  const [selecting, setSelecting] = useState(false)
  const [useLedger, setUseLedger] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const plan = useMemo(() => buildPlan(rows, source), [rows, source])
  const counts = {
    total: rows.length,
    duplicate: rows.filter((r) => r.status.kind === 'duplicate').length,
    match: rows.filter((r) => r.action === 'link' && r.include).length,
    nocat: plan.inserts.filter((i) => i.needs_review).length,
  }
  const kinds = source.type === 'card' ? CARD_KINDS : ACCOUNT_KINDS

  // Conciliação: saldo do banco no fim do extrato x saldo calculado pelo app depois desta importação
  const ledger = parsed.ledgerBalance
  const reconciliation = useMemo(() => {
    if (!account || !ledger) return null
    const planned = plan.inserts.map((p, i) => ({
      id: `novo-${i}`, ownerId: account.owner_id, kind: p.kind, scope: p.scope, date: p.date, amountCents: p.amount_cents,
      accountId: p.account_id, cardId: p.card_id, transferAccountId: p.transfer_account_id, direction: p.direction,
      categoryId: p.category_id, description: p.description, installmentNumber: p.installment_number,
      installmentTotal: p.installment_total, outsideAverage: false,
    }))
    const ref = { id: account.id, ownerId: account.owner_id, referenceBalanceCents: account.reference_balance_cents, referenceDate: account.reference_date }
    const app = currentBalance(ref, [...stored, ...planned], ledger.date)
    return { app, bank: ledger.cents, diff: ledger.cents - app }
  }, [account, ledger, plan.inserts, stored])

  function update(index: number, patch: Partial<ReviewRow>, propagate = false) {
    setTouched((old) => new Set(old).add(index))
    setRows((old) => {
      const next = [...old]
      const cur = next[index]
      if (!cur) return old
      next[index] = { ...cur, ...patch }
      if (propagate && patch.categoryId !== undefined) {
        // Mesma categoria para as outras linhas do mesmo estabelecimento que você ainda não mexeu
        const key = merchantKey(cur.row.description)
        next.forEach((r, i) => {
          if (i !== index && !touched.has(i) && key && merchantKey(r.row.description) === key && r.kind === cur.kind) {
            next[i] = { ...r, categoryId: patch.categoryId ?? null }
          }
        })
      }
      return next
    })
  }

  function bulk(patch: Partial<ReviewRow>) {
    setRows((old) => old.map((r, i) => (selected.has(i) ? { ...r, ...patch } : r)))
    setTouched((old) => new Set([...old, ...selected]))
  }

  async function confirm() {
    setError(null)
    if (plan.errors.length > 0) return setError(`Corrija ${plan.errors.length} linha(s) marcada(s) antes de confirmar.`)
    if (plan.inserts.length === 0 && plan.links.length === 0) return setError('Nada para importar: tudo já existe ou foi marcado para ignorar.')
    const dates = parsed.rows.map((r) => r.date).sort()
    try {
      const result = await run.mutateAsync({
        batch: {
          account_id: source.type === 'account' ? source.id : null,
          card_id: source.type === 'card' ? source.id : null,
          format: parsed.format, bank: parsed.bank?.slice(0, 40) ?? null,
          period_start: dates[0] ?? null, period_end: dates[dates.length - 1] ?? null,
        },
        inserts: plan.inserts,
        links: plan.links,
      })
      // Uso das regras: só conta a linha que ficou com a categoria que a regra deu
      const ruleList = (rules.data ?? []).map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope }))
      const used = ruleUses(plan.inserts.filter((t) => t.category_id !== null && applyRules(t.description, ruleList)?.categoryId === t.category_id).map((t) => t.description), ruleList)
      const uses = (rules.data ?? []).filter((r) => used.has(r.pattern)).map((r) => ({ id: r.id, count: r.use_count + (used.get(r.pattern) ?? 0) }))
      if (uses.length > 0) await markUsed.mutateAsync(uses).catch(() => undefined)
      for (const i of remember) {
        const r = rows[i]
        const pattern = r ? merchantKey(r.row.description) : ''
        if (r && pattern && r.categoryId) {
          await saveRule.mutateAsync({ pattern, category_id: r.categoryId, scope: r.kind === 'expense' || r.kind === 'refund' ? r.scope : null }).catch(() => undefined)
        }
      }
      if (account && ledger && useLedger) {
        await updateRef.mutateAsync({ id: account.id, cents: ledger.cents, date: ledger.date }).catch(() => undefined)
      }
      if (fileLimit !== null && fileLimit !== savedLimit && useLimit) {
        await updateLimit.mutateAsync({ kind: source.type === 'card' ? 'card' : 'account', id: source.id, cents: fileLimit }).catch(() => undefined)
      }
      onDone(result)
    } catch {
      setError('Não foi possível salvar a importação. Se algo chegou a ser salvo, aparece em “Importações anteriores” e pode ser desfeito.')
    }
  }

  const visible = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => filter === 'all' || (filter === 'new' && r.status.kind !== 'duplicate')
      || (filter === 'duplicate' && r.status.kind === 'duplicate')
      || (filter === 'nocat' && r.include && r.categoryId === null && (r.kind === 'expense' || r.kind === 'income' || r.kind === 'refund')))
  const errorLines = new Map(plan.errors.map((e) => [e.line, e.message]))

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="rounded-3xl bg-card shadow-[var(--shadow-soft)] p-3 text-sm">
        <p className="font-medium">{sourceLabel}{parsed.bank ? ` · arquivo do ${parsed.bank}` : ''}</p>
        <p>
          {counts.total} linha(s) lida(s): <strong>{plan.inserts.length} nova(s)</strong>
          {counts.duplicate > 0 && <>, {counts.duplicate} já importada(s)</>}
          {counts.match > 0 && <>, {counts.match} igual(is) a lançamento(s) que você já tinha</>}
          {counts.nocat > 0 && <>, {counts.nocat} sem categoria (ficam “a revisar”)</>}
          {plan.errors.length > 0 && <>, <strong className="text-bad">{plan.errors.length} precisa(m) de ajuste</strong></>}.
        </p>
      </div>

      {parsed.card && (
        <Notice>
          Fatura{parsed.card.last4 ? ` do cartão final ${parsed.card.last4}` : ''}, vence {formatDateBR(parsed.card.due)}.
          {parsed.card.statedTotalCents !== null && <> Total da fatura: <Money cents={parsed.card.statedTotalCents} className="font-semibold" />.</>}
          {' '}Parcelas de compras antigas aparecem na data em que são cobradas.
        </Notice>
      )}
      {parsed.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
      {fileLimit !== null && (
        <Notice>
          {source.type === 'card' ? 'Limite total de crédito' : 'Limite da conta'} no arquivo: <Money cents={fileLimit} className="font-semibold" />
          {fileLimit === savedLimit ? ' (igual ao que já está guardado).' : '.'}
          {fileLimit !== savedLimit && (
            <label className="mt-2 flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5" checked={useLimit} onChange={(e) => setUseLimit(e.target.checked)} />
              Guardar este limite {source.type === 'card' ? 'no cartão' : 'na conta'}
            </label>
          )}
        </Notice>
      )}

      {parsed.unreadable.length > 0 && (
        <Notice tone="warn">
          <p className="font-medium">{parsed.unreadable.length} linha(s) não puderam ser lidas e NÃO serão importadas:</p>
          <ul className="mt-1 list-disc pl-5">
            {parsed.unreadable.slice(0, 20).map((u) => <li key={u.line}>Linha {u.line}: {u.reason} — <span className="break-all text-muted">{u.raw}</span></li>)}
          </ul>
          <p className="mt-1">Se forem importantes, lance à mão.</p>
        </Notice>
      )}

      {reconciliation && ledger && (
        <Notice tone={reconciliation.diff === 0 ? 'ok' : 'warn'}>
          <p>Saldo do banco em {formatDateBR(ledger.date)}: <Money cents={reconciliation.bank} /> · no app (com esta importação): <Money cents={reconciliation.app} />.</p>
          {reconciliation.diff !== 0 && <p>Diferença de <Money cents={reconciliation.diff} signed />. Pode faltar algum lançamento antigo ou o saldo inicial da conta estar diferente.</p>}
          <label className="mt-2 flex min-h-11 items-center gap-2">
            <input type="checkbox" className="size-5" checked={useLedger} onChange={(e) => setUseLedger(e.target.checked)} />
            Usar o saldo do banco como saldo de referência da conta
          </label>
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Mostrar">
        {([['all', 'Todas'], ['new', 'Novas'], ['duplicate', 'Já existiam'], ['nocat', 'Sem categoria']] as [Filter, string][]).map(([f, label]) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
            className={`min-h-11 rounded-full border px-4 text-sm ${filter === f ? 'border-brand bg-brand text-brand-ink' : 'border-line bg-card'}`}>{label}</button>
        ))}
        <Button variant="secondary" aria-pressed={selecting} onClick={() => { setSelecting(!selecting); setSelected(new Set()) }}>
          {selecting ? 'Terminar seleção' : 'Selecionar vários'}
        </Button>
      </div>

      {selecting && selected.size > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-2 text-sm shadow">
          <span className="font-medium">{selected.size} selecionada(s):</span>
          <select className={`${selectClass} w-auto`} aria-label="Categoria para as selecionadas" defaultValue="" onChange={(e) => {
            if (e.target.value) bulk({ categoryId: e.target.value })
            e.target.value = ''
          }}>
            <option value="">Mudar categoria…</option>
            <CategoryOptions categories={categories} kind="expense" />
            <CategoryOptions categories={categories} kind="income" suffix=" (receita)" />
          </select>
          <Button variant="secondary" onClick={() => bulk({ scope: 'household' })}>Marcar Casa</Button>
          <Button variant="secondary" onClick={() => bulk({ scope: 'personal' })}>Marcar Pessoal</Button>
          <Button variant="secondary" onClick={() => bulk({ include: false })}>Não importar</Button>
          <Button variant="ghost" onClick={() => setSelected(new Set())}>Limpar seleção</Button>
        </div>
      )}

      <ul className="flex flex-col gap-2">
        {visible.map(({ r, i }) => {
          const err = errorLines.get(r.row.line)
          const canHousehold = r.kind === 'expense' || r.kind === 'refund'
          const hasCategory = r.kind === 'expense' || r.kind === 'income' || r.kind === 'refund'
          const key = merchantKey(r.row.description)
          return (
            <li key={i} className={`flex min-w-0 flex-col gap-2 rounded-lg border p-3 ${err ? 'border-bad' : 'border-line'} ${r.include ? 'bg-card' : 'bg-paper opacity-70'}`}>
              <div className="flex items-start gap-3">
                {selecting && <input type="checkbox" className="mt-1 size-5 shrink-0" aria-label={`Selecionar ${r.row.description}`}
                  checked={selected.has(i)} onChange={(e) => setSelected((old) => {
                    const n = new Set(old)
                    if (e.target.checked) n.add(i)
                    else n.delete(i)
                    return n
                  })} />}
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium">{r.row.description}</p>
                  <p className="text-sm text-muted">
                    {formatDateBR(r.row.date)}
                    {r.installment && <> · parcela {r.installment.number}/{r.installment.total}</>}
                    {r.status.kind === 'duplicate' && <> · <span className="font-medium text-ink">já importado{r.status.reason === 'other_side' ? ' pela outra conta' : r.status.reason === 'other_file' ? ' (outro arquivo)' : ''}</span></>}
                    {r.status.kind === 'match' && <> · <span className="font-medium text-ink">igual a “{r.status.description}” de {formatDateBR(r.status.date)}</span></>}
                  </p>
                </div>
                <Money cents={r.row.signedCents} signed className="shrink-0 font-semibold" />
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-5" checked={r.include} onChange={(e) => update(i, { include: e.target.checked })} />
                  Importar
                </label>
                {r.status.kind === 'match' && r.include && (
                  <select className={selectClass} aria-label="O que fazer" value={r.action} onChange={(e) => update(i, { action: e.target.value as ReviewRow['action'] })}>
                    <option value="link">É o mesmo: só conferir</option>
                    <option value="insert">É outro: criar novo</option>
                  </select>
                )}
                {r.include && r.action === 'insert' && (
                  <select className={selectClass} aria-label="Tipo" value={r.kind} onChange={(e) => {
                    const kind = e.target.value as ImportKind
                    update(i, { kind, include: kind !== 'ignore', scope: kind === 'expense' || kind === 'refund' ? r.scope : 'personal', categoryId: null })
                  }}>
                    {kinds.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
                  </select>
                )}
                {r.include && r.action === 'insert' && hasCategory && (
                  <select className={selectClass} aria-label="Categoria" value={r.categoryId ?? ''} onChange={(e) => update(i, { categoryId: e.target.value || null }, true)}>
                    <option value="">Sem categoria</option>
                    <CategoryOptions categories={categories} kind={r.kind === 'income' ? 'income' : 'expense'} keep={r.categoryId} />
                  </select>
                )}
                {r.include && r.action === 'insert' && r.kind === 'transfer' && (
                  <select className={selectClass} aria-label="Outra conta" value={r.counterpartId ?? ''} onChange={(e) => update(i, { counterpartId: e.target.value || null })}>
                    <option value="">{r.row.signedCents < 0 ? 'Para qual conta?' : 'De qual conta?'}</option>
                    {accounts.filter((a) => a.id !== source.id).map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
                  </select>
                )}
                {r.include && r.action === 'insert' && r.kind === 'card_payment' && (source.type === 'card' ? (
                  <select className={selectClass} aria-label="Conta que pagou" value={r.counterpartId ?? ''} onChange={(e) => update(i, { counterpartId: e.target.value || null })}>
                    <option value="">Qual conta pagou?</option>
                    {accounts.map((a) => <option key={a.id} value={a.id}>{a.nickname}</option>)}
                  </select>
                ) : (
                  <select className={selectClass} aria-label="Cartão pago" value={r.counterpartId ?? ''} onChange={(e) => update(i, { counterpartId: e.target.value || null })}>
                    <option value="">Qual cartão?</option>
                    {cards.map((c) => <option key={c.id} value={c.id}>{c.nickname}</option>)}
                  </select>
                ))}
              </div>

              {r.include && r.action === 'insert' && canHousehold && (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <div role="radiogroup" aria-label="Pessoal ou Casa" className="inline-flex rounded-3xl bg-card shadow-[var(--shadow-soft)]">
                    {(['personal', 'household'] as const).map((s) => (
                      <button key={s} type="button" role="radio" aria-checked={r.scope === s} onClick={() => update(i, { scope: s })}
                        className={`min-h-11 px-4 first:rounded-l-lg last:rounded-r-lg ${r.scope === s ? 'bg-brand text-brand-ink' : ''}`}>
                        {s === 'personal' ? 'Pessoal' : 'Casa (50/50)'}
                      </button>
                    ))}
                  </div>
                  {key && r.categoryId && (
                    <label className="flex min-h-11 items-center gap-2">
                      <input type="checkbox" className="size-5" checked={remember.has(i)} onChange={(e) => setRemember((old) => {
                        const n = new Set(old)
                        if (e.target.checked) n.add(i)
                        else n.delete(i)
                        return n
                      })} />
                      Fazer sempre assim para “{key}”
                    </label>
                  )}
                </div>
              )}
              {err && <p role="alert" className="text-sm text-bad">{err}</p>}
            </li>
          )
        })}
      </ul>

      {error && <Notice tone="bad">{error}</Notice>}
      {plan.errors.length > 0 && <Notice tone="bad">Ajuste a(s) {plan.errors.length} linha(s) em vermelho, ou desmarque “Importar” nela(s), para poder confirmar.</Notice>}
      <div className="sticky bottom-20 z-10 flex flex-wrap gap-2 rounded-2xl border border-line bg-card p-2 md:bottom-2">
        <Button onClick={() => void confirm()} disabled={run.isPending || plan.errors.length > 0}>
          {run.isPending ? 'Salvando…' : `Confirmar ${plan.inserts.length} novo(s)${plan.links.length ? ` e conferir ${plan.links.length}` : ''}`}
        </Button>
        <Button variant="secondary" onClick={onCancel}>Cancelar</Button>
      </div>
    </div>
  )
}
