import { useState, type FormEvent } from 'react'
import { Arquivo, type Origem } from '../components/importar/Arquivo'
import { Colunas } from '../components/importar/Colunas'
import { Conferir, type ImportDone, type LastImport, type MissingItem } from '../components/importar/Conferir'
import { Etapas, type Etapa } from '../components/importar/Etapas'
import { Pronto } from '../components/importar/Pronto'
import { PageTop } from '../components/layout/PageTop'
import { Sheet } from '../components/layout/Sheet'
import { useToast } from '../components/Toast'
import { Button, Esqueleto, Notice, QuemVe } from '../components/ui'
import {
  toTx, useAccounts, useCards, useCategories, useCategoryRules, useImportBatches, useImportTemplates, useTransactions, useUndoImport,
} from '../data/finance'
import { useViewer } from '../data/viewer'
import { importReminders } from '../domain/importReminders'
import { sourceHint } from '../domain/importScreen'
import { cardInvoices } from '../domain/planning'
import { classifyRows, fingerprints } from '../import/dedupe'
import { decodeText } from '../import/decode'
import { detectInstallment } from '../import/installments'
import { isItauStatement, parseItauStatement } from '../import/itauExtratoPdf'
import { isItauInvoice, parseItauPdf } from '../import/itauPdf'
import { isItauXlsx, parseItauXlsx } from '../import/itauXlsx'
import { parseOfx } from '../import/ofx'
import { pdfItems, PdfPasswordError, toLines } from '../import/pdfText'
import { buildReviewRows, existingForSource, sourceKey, type ExistingInfo, type ReviewRow, type Source, type StoredTx } from '../import/plan'
import { missingFromFile, periodGap, refundCandidates } from '../domain/importSections'
import { useHomePrefs } from '../data/homePrefs'
import type { ParseResult } from '../import/types'
import { readXlsx } from '../import/xlsx'
import { formatDateBR, todayInSaoPaulo } from '../lib/dates'
import { useMedia } from '../lib/useMedia'

const MAX_BYTES = 5 * 1024 * 1024

type Step =
  | { kind: 'choose' }
  | { kind: 'csv'; text: string; fileName: string; source: Source }
  | { kind: 'review'; parsed: ParseResult; rows: ReviewRow[]; fileName: string; source: Source; viaCsv: boolean; missing: MissingItem[]; lastImport: LastImport | null; gap: { from: string; to: string } | null }
  | { kind: 'done'; done: ImportDone; source: Source; viaCsv: boolean }

/** Arquivo lido antes de a pessoa dizer de onde ele é: fica só em memória até ela escolher. */
type Pending = { kind: 'parsed'; parsed: ParseResult; fileName: string } | { kind: 'csv'; text: string; fileName: string }

function parseSource(value: string): Source | null {
  const [type, id] = value.split(':')
  if (!id || (type !== 'account' && type !== 'card')) return null
  return { type, id }
}

export function Importar() {
  const { meId } = useViewer()
  const wide = useMedia('(min-width: 1024px)')
  const accounts = useAccounts(meId)
  const cards = useCards(meId)
  const categories = useCategories()
  const txs = useTransactions(meId)
  const rules = useCategoryRules(meId)
  const batches = useImportBatches(meId)
  const templates = useImportTemplates(meId)
  const undo = useUndoImport()
  const { importSettings } = useHomePrefs()
  const toast = useToast()

  const [step, setStep] = useState<Step>({ kind: 'choose' })
  const [sourceValue, setSourceValue] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** PDF com senha: o arquivo fica só em memória até a pessoa digitar a senha (que também não é guardada) */
  const [locked, setLocked] = useState<{ data: Uint8Array; fileName: string; wrong: boolean } | null>(null)
  const [password, setPassword] = useState('')

  const today = todayInSaoPaulo()
  const activeAccounts = (accounts.data ?? []).filter((a) => !a.archived)
  const activeCards = (cards.data ?? []).filter((c) => !c.archived)
  const allBatches = batches.data ?? []
  const nameOf = (s: Source | null) => {
    if (!s) return ''
    return (s.type === 'account' ? activeAccounts.find((a) => a.id === s.id) : activeCards.find((c) => c.id === s.id))?.nickname ?? ''
  }
  const origens: Origem[] = [
    ...activeAccounts.map((a) => {
      const last = allBatches.find((b) => b.account_id === a.id)
      return { value: `account:${a.id}`, id: a.id, kind: 'account' as const, name: a.nickname, last4: null, hint: sourceHint({ kind: 'account', lastImportAt: last?.created_at ?? null }, today) }
    }),
    ...activeCards.map((c) => {
      const last = allBatches.find((b) => b.card_id === c.id)
      return {
        value: `card:${c.id}`, id: c.id, kind: 'card' as const, name: c.nickname, last4: c.last4,
        hint: sourceHint({ kind: 'card', closingDay: c.closing_day, lastImportAt: last?.created_at ?? null, lastPeriodEnd: last?.period_end ?? null }, today),
      }
    }),
  ]
  const reminders = importReminders({
    cards: activeCards.map((c) => ({ id: c.id, nickname: c.nickname, closingDay: c.closing_day, archived: c.archived })),
    accounts: activeAccounts,
    batches: allBatches.map((b) => ({ cardId: b.card_id, accountId: b.account_id, createdAt: b.created_at, periodEnd: b.period_end })),
    today,
  })

  async function prepareReview(parsed: ParseResult, fileName: string, source: Source, viaCsv: boolean) {
    if (!meId) return
    const stored: StoredTx[] = (txs.data ?? []).map((r) => ({ ...toTx(r), fingerprint: r.fingerprint, externalId: r.external_id, importBatchId: r.import_batch_id }))
    const batchSource = new Map(allBatches.map((b) => [b.id, b.account_id ? `account:${b.account_id}` : `card:${b.card_id ?? ''}`]))
    const batchCreated = new Map(allBatches.map((b) => [b.id, b.created_at]))
    const fps = await fingerprints(parsed.rows, sourceKey(source))
    const existing = existingForSource(stored, source, batchSource)
      .map((e) => ({ ...e, batchCreatedAt: e.importBatchId ? batchCreated.get(e.importBatchId) ?? null : null }))
    const installments = parsed.rows.map((r) => r.installment ?? detectInstallment(r.description))
    const statuses = classifyRows(parsed.rows, fps, existing, installments, importSettings)
    const byId = new Map(stored.map((t) => [t.id, t]))
    const info = (id: string): ExistingInfo | null => {
      const t = byId.get(id)
      return t ? { id: t.id, categoryId: t.categoryId, scope: t.scope, personId: t.personId ?? null, personCents: t.personCents ?? null, description: t.description, date: t.date } : null
    }
    const existingById = new Map(existing.map((e) => [e.id, info(e.id)]).filter((x): x is [string, ExistingInfo] => x[1] !== null))
    // Estorno: só para linha nova, contra compras (saída) já no app desta origem
    const refunds = refundCandidates(parsed.rows, existing.filter((e) => e.signedCents < 0 && !e.otherSide), importSettings.refundDays)
      .map((e, i) => (e && statuses[i]?.kind === 'new' ? info(e.id) : null))
    const paidFromSource = source.type === 'account' ? activeCards.filter((c) => c.payment_account_id === source.id) : []
    const openInvoices = paidFromSource.flatMap((c) => cardInvoices(stored, { id: c.id, closingDay: c.closing_day, dueDay: c.due_day }, today)
      .filter((inv) => inv.state === 'open' || inv.state === 'closed').map((inv) => ({ cardId: c.id, amountCents: inv.total - inv.paid })))
    const card = source.type === 'card' ? activeCards.find((c) => c.id === source.id) : undefined
    const rows = buildReviewRows({
      rows: parsed.rows, fingerprints: fps, statuses, source,
      rules: (rules.data ?? []).map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope, kind: r.kind, personId: r.person_id, renameTo: r.rename_to })),
      history: stored,
      categories: categories.data ?? [],
      cardsPaidFromSource: paidFromSource.map((c) => c.id),
      openInvoices,
      cardPaymentAccountId: card?.payment_account_id ?? null,
      existingById, refunds,
    })
    // "Sumiu do arquivo" e a última importação desta origem
    const key = sourceKey(source)
    const sameSource = allBatches.filter((b) => batchSource.get(b.id) === key)
    const dates = parsed.rows.map((r) => r.date).sort()
    const matched = new Set(statuses.flatMap((st) => ('txId' in st && st.txId ? [st.txId] : [])))
    const missing = dates.length === 0 ? [] : missingFromFile(existing, { start: dates[0] ?? '', end: dates[dates.length - 1] ?? '' }, new Set(sameSource.map((b) => b.id)), matched)
      .map((e) => ({ id: e.id, date: e.date, description: e.description, signedCents: e.signedCents, since: e.batchCreatedAt ?? null }))
    const last = sameSource[0]
    const lastImport = last ? { createdAt: last.created_at, periodEnd: last.period_end, newCount: last.new_count } : null
    const gap = periodGap(last?.period_end ?? null, dates[0] ?? null)
    setStep({ kind: 'review', parsed, rows, fileName, source, viaCsv, missing, lastImport, gap })
  }

  /** Confere se o arquivo é da origem escolhida (conta × cartão, final do cartão) antes de conferir. */
  async function checkAndReview(parsed: ParseResult, fileName: string, source: Source) {
    // O aviso aparece, mas a conferência abre (a pessoa decide).
    if (parsed.statementType === 'card' && source.type === 'account') setError('Este arquivo parece ser de cartão de crédito, mas você escolheu uma conta. Confira a origem.')
    else if (parsed.statementType === 'bank' && source.type === 'card') setError('Este arquivo parece ser de conta corrente, mas você escolheu um cartão. Confira a origem.')
    const chosen = source.type === 'card' ? activeCards.find((c) => c.id === source.id) : undefined
    const fileLast4 = parsed.card?.last4
    if (chosen?.last4 && fileLast4 && chosen.last4 !== fileLast4) {
      setPending({ kind: 'parsed', parsed, fileName })
      return setError(`Esta fatura é do cartão final ${fileLast4}, mas você escolheu o final ${chosen.last4}. Confira a origem.`)
    }
    setPending(null)
    await prepareReview(parsed, fileName, source, false)
  }

  /** Com a origem escolhida segue; sem ela, tenta descobrir pelo final do cartão; senão espera a escolha. */
  async function gotFile(p: Pending, chosen: Source | null) {
    let source = chosen
    if (!source && p.kind === 'parsed' && p.parsed.card?.last4) {
      const same = activeCards.filter((c) => c.last4 === p.parsed.card?.last4)
      if (same.length === 1 && same[0]) {
        source = { type: 'card', id: same[0].id }
        setSourceValue(`card:${same[0].id}`)
      }
    }
    if (!source) return setPending(p)
    if (p.kind === 'csv') {
      setPending(null)
      return setStep({ kind: 'csv', text: p.text, fileName: p.fileName, source })
    }
    await checkAndReview(p.parsed, p.fileName, source)
  }

  async function onFile(file: File) {
    setError(null)
    if (file.size > MAX_BYTES) return setError('Arquivo grande demais (máximo 5 MB).')
    setBusy(true)
    try {
      // Lido só aqui no aparelho. O arquivo não é enviado nem guardado.
      const data = new Uint8Array(await file.arrayBuffer())
      if (/\.pdf$/i.test(file.name)) await readPdf(data, file.name)
      else if (/\.xlsx$/i.test(file.name)) {
        const grid = readXlsx(data)
        if (!isItauXlsx(grid)) setError('Ainda não sei ler esta planilha. Por enquanto: fatura aberta do Itaú. Use OFX ou CSV.')
        else await gotFile({ kind: 'parsed', parsed: parseItauXlsx(grid), fileName: file.name }, parseSource(sourceValue))
      } else {
        const { text } = decodeText(data)
        await gotFile(/<OFX>/i.test(text) ? { kind: 'parsed', parsed: parseOfx(text), fileName: file.name } : { kind: 'csv', text, fileName: file.name }, parseSource(sourceValue))
      }
    } catch {
      setError('Não consegui ler o arquivo. Confira se é OFX, CSV, PDF ou Excel do banco.')
    } finally {
      setBusy(false)
    }
  }

  async function readPdf(data: Uint8Array, fileName: string, pass?: string) {
    try {
      const pages = await pdfItems(data.slice(), pass)
      setLocked(null)
      setPassword('')
      const single = toLines(pages, 1)
      if (isItauStatement(single)) return await gotFile({ kind: 'parsed', parsed: parseItauStatement(single), fileName }, parseSource(sourceValue))
      const two = toLines(pages, 2)
      if (isItauInvoice(two)) return await gotFile({ kind: 'parsed', parsed: parseItauPdf(two), fileName }, parseSource(sourceValue))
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

  function onSource(value: string) {
    setSourceValue(value)
    setError(null)
    const s = parseSource(value)
    if (pending && s) void gotFile(pending, s)
  }

  async function onUndo(batchId: string) {
    if (!window.confirm('Desfazer esta importação? Todos os lançamentos que ela criou serão apagados.')) return
    try {
      await undo.mutateAsync(batchId)
      toast({ message: 'Importação desfeita.' })
      if (step.kind === 'done' && step.done.batchId === batchId) setStep({ kind: 'choose' })
    } catch {
      toast({ message: 'Não foi possível desfazer.' })
    }
  }

  const restart = () => { setStep({ kind: 'choose' }); setError(null); setPending(null) }
  const loading = accounts.isPending || cards.isPending || txs.isPending || batches.isPending
  const etapa: Etapa = step.kind === 'choose' ? 'arquivo' : step.kind === 'csv' ? 'colunas' : step.kind === 'review' ? 'conferir' : 'pronto'
  const period = step.kind === 'review' ? step.parsed.rows.map((r) => r.date).sort() : []
  const doneName = step.kind === 'done' ? nameOf(step.source) : ''
  const subtitle = step.kind === 'choose' ? 'Escolha o arquivo do banco'
    : step.kind === 'csv' ? `${step.fileName} · ${nameOf(step.source)} · diga o que é cada coluna`
      : step.kind === 'review' ? `${step.fileName} · ${nameOf(step.source)}${period.length ? ` · ${formatDateBR(period[0] ?? '').slice(0, 5)} a ${formatDateBR(period[period.length - 1] ?? '').slice(0, 5)}` : ''}`
        : `${doneName} ${step.source.type === 'card' ? 'atualizado' : 'atualizada'}`

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageTop title="Importar arquivo" subtitle={subtitle} />
      <Etapas current={etapa} skippedColumns={(step.kind === 'review' || step.kind === 'done') && !step.viaCsv} />
      {error && <Notice tone="warn">{error}</Notice>}

      {step.kind === 'choose' && (loading ? <Esqueleto /> : (
        <Arquivo origens={origens} value={sourceValue} onSource={onSource} onFile={(f) => void onFile(f)} busy={busy}
          pending={pending?.fileName ?? null} reminders={reminders} onUndo={(id) => void onUndo(id)} undoing={undo.isPending} wide={wide}
          anteriores={allBatches.map((b) => ({
            id: b.id, date: b.created_at, format: b.format, fileName: b.file_name, batch: b,
            name: nameOf(b.account_id ? { type: 'account', id: b.account_id } : { type: 'card', id: b.card_id ?? '' }) || 'Conta arquivada',
          }))} />
      ))}

      {step.kind === 'csv' && (
        <Colunas text={step.text} wide={wide} invertDefault={step.source.type === 'card'}
          templates={(templates.data ?? []).map((t) => ({ name: t.name, config: t.config }))}
          onCancel={restart}
          onDone={(parsed) => void prepareReview(parsed, step.fileName, step.source, true)} />
      )}

      {step.kind === 'review' && (
        <Conferir key={step.fileName} parsed={step.parsed} initialRows={step.rows} source={step.source} wide={wide}
          account={step.source.type === 'account' ? activeAccounts.find((a) => a.id === step.source.id) ?? null : null}
          accounts={activeAccounts} cards={activeCards} categories={categories.data ?? []} stored={(txs.data ?? []).map(toTx)}
          missing={step.missing} lastImport={step.lastImport} gap={step.gap} fileName={step.fileName}
          onCancel={restart}
          onDone={(done) => { setStep({ kind: 'done', done, source: step.source, viaCsv: step.viaCsv }); setError(null) }} />
      )}

      {step.kind === 'done' && (
        <Pronto done={step.done} sourceName={doneName} wide={wide} onAgain={restart} undoing={undo.isPending}
          onUndo={() => void onUndo(step.done.batchId)} />
      )}

      <QuemVe resumo="o arquivo não sai do aparelho; banco e saldos são só seus">
        O que você marcar como Casa aparece para a casa só com data, descrição, valor, categoria, parcela e quem pagou. O arquivo, o banco, o cartão e os saldos são só seus.
      </QuemVe>

      <Sheet open={locked !== null} onClose={() => { setLocked(null); setPassword('') }} title="Este PDF tem senha" side="center">
        <form onSubmit={(e) => void onPassword(e)} className="flex flex-col gap-3">
          <p className="text-sm text-muted">Alguns bancos protegem a fatura com senha.</p>
          {locked?.wrong && <Notice tone="bad">Senha incorreta. Tente de novo.</Notice>}
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Senha do PDF</span>
            <input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)}
              className="min-h-11 rounded-xl border border-line bg-card px-3 text-base text-ink" />
          </label>
          <p className="text-xs text-muted">A senha é usada só agora, neste aparelho, e não fica guardada. Nunca é a senha do banco.</p>
          <Button type="submit" disabled={busy || !password}>{busy ? 'Abrindo…' : 'Abrir'}</Button>
        </form>
      </Sheet>
    </div>
  )
}
