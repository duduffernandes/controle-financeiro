import { useMemo, useState, type ReactNode } from 'react'
import { useApplyFixes, useImportBatches, useRevertChanges, useTransactions } from '../../data/finance'
import { useHomePrefs } from '../../data/homePrefs'
import { useViewer } from '../../data/viewer'
import { displayName } from '../../domain/cleanName'
import { lateRefunds, manualTwins, valueDuplicates, type Finding, type ReviewTx } from '../../domain/importReviews'
import { DEFAULT_IMPORT_SETTINGS, parseImportSettings, type ImportSettings } from '../../domain/importSettings'
import type { TxPatch } from '../../import/plan'
import { formatDateBR, todayInSaoPaulo } from '../../lib/dates'
import { Money } from '../Money'
import { Panel } from '../plan/parts'
import { useToast } from '../Toast'
import { Button, Notice, Vazio } from '../ui'

type Kind = Finding['kind']
const dm = (iso: string) => formatDateBR(iso).slice(0, 5)
const input = 'min-h-11 w-24 rounded-xl border border-line bg-card px-3 text-base text-ink'
const yearAgo = (today: string) => `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`

/** Ajustes → Importação: os limites da conferência (personalizáveis) e revisões para corrigir o que já entrou. */
export function Importacao() {
  const { meId } = useViewer()
  const prefs = useHomePrefs()
  const toast = useToast()
  const txs = useTransactions(meId)
  const batches = useImportBatches(meId)
  const apply = useApplyFixes()
  const revert = useRevertChanges()
  const today = todayInSaoPaulo()
  const s = prefs.importSettings

  // ----- padrões -----
  const [draft, setDraft] = useState<Record<keyof ImportSettings, string> | null>(null)
  const form = draft ?? { valuePct: String(s.valuePct), valueCents: String(s.valueCents / 100).replace('.', ','), refundDays: String(s.refundDays), manualMonths: String(s.manualMonths) }
  const parsed = parseImportSettings({
    valuePct: Number(form.valuePct), valueCents: Math.round(Number(form.valueCents.replace(',', '.')) * 100),
    refundDays: Number(form.refundDays), manualMonths: Number(form.manualMonths),
  })
  const invalid = (k: keyof ImportSettings, raw: number) => Number.isNaN(raw) || parsed[k] !== raw
  const bad = [
    invalid('valuePct', Number(form.valuePct)) && 'Diferença de valor: de 0 a 20%.',
    invalid('valueCents', Math.round(Number(form.valueCents.replace(',', '.')) * 100)) && 'Diferença em reais: de R$ 0 a R$ 20.',
    invalid('refundDays', Number(form.refundDays)) && 'Estorno: de 7 a 730 dias.',
    invalid('manualMonths', Number(form.manualMonths)) && 'Lançado à mão: de 1 a 12 meses.',
  ].filter(Boolean) as string[]
  const isDefault = JSON.stringify(s) === JSON.stringify(DEFAULT_IMPORT_SETTINGS)
  const campo = (k: keyof ImportSettings, label: string, unit: string, hint: string) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <span className="flex items-center gap-2">
        <input className={input} inputMode="decimal" value={form[k]} onChange={(e) => setDraft({ ...form, [k]: e.target.value })} />
        <span className="text-muted">{unit}</span>
      </span>
      <span className="text-xs text-muted">{hint}</span>
    </label>
  )
  const padroes = (
    <Panel id="padroes-importacao" title="Como a conferência decide" icon="sliders">
      <p className="text-sm text-muted">Valem para a próxima importação. O que já entrou não muda (para isso use as revisões).</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {campo('valuePct', '“Valor mudou” até', '%', 'Diferença pequena do mesmo lançamento vira dúvida “valor mudou”.')}
        {campo('valueCents', 'ou até', 'reais', 'Vale o maior dos dois (padrão: 5% ou R$ 2).')}
        {campo('refundDays', 'Estorno até', 'dias depois da compra', 'Crédito com o valor de uma compra vira dúvida “parece um estorno”.')}
        {campo('manualMonths', 'Lançado à mão até', 'meses antes', 'Compra que você lançou à mão e aparece no arquivo vira dúvida.')}
      </div>
      {bad.length > 0 && <Notice tone="warn">{bad.join(' ')}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={draft === null || bad.length > 0} onClick={() => { prefs.setImportSettings(parsed); setDraft(null); toast({ message: 'Padrões da importação salvos.' }) }}>Salvar</Button>
        <Button variant="secondary" disabled={isDefault && draft === null} onClick={() => { prefs.setImportSettings(DEFAULT_IMPORT_SETTINGS); setDraft(null); toast({ message: 'Padrões voltaram ao original.' }) }}>Voltar ao padrão</Button>
      </div>
    </Panel>
  )

  // ----- revisões -----
  const all: ReviewTx[] = useMemo(() => (txs.data ?? []).map((r) => ({
    id: r.id, ownerId: r.owner_id, kind: r.kind, scope: r.scope, date: r.date, amountCents: r.amount_cents, accountId: r.account_id,
    cardId: r.card_id, transferAccountId: r.transfer_account_id, direction: r.direction, categoryId: r.category_id, description: r.description,
    installmentNumber: r.installment_number, installmentTotal: r.installment_total, outsideAverage: r.outside_average, invoiceDue: r.invoice_due,
    fingerprint: r.fingerprint, externalId: r.external_id, importBatchId: r.import_batch_id, originalDescription: null,
  })), [txs.data])
  const byId = useMemo(() => new Map(all.map((t) => [t.id, t])), [all])
  const batchDates = useMemo(() => new Map((batches.data ?? []).map((b) => [b.id, b.created_at])), [batches.data])
  const [open, setOpen] = useState<Set<Kind>>(() => new Set())
  const [refundDays, setRefundDays] = useState('180')
  const [months, setMonths] = useState(String(s.manualMonths))
  const daysN = Math.min(730, Math.max(7, Number(refundDays) || 180))
  const monthsN = Math.min(12, Math.max(1, Number(months) || s.manualMonths))
  const found: Record<Kind, Finding[]> = useMemo(() => {
    const live = (f: Finding[]) => f.filter((x) => !prefs.dismissed.has(x.key))
    return {
      valor: live(valueDuplicates(all, s, yearAgo(today), batchDates)),
      estorno: live(lateRefunds(all, daysN, yearAgo(today))),
      mao: live(manualTwins(all, monthsN, today)),
    }
  }, [all, s, today, batchDates, daysN, monthsN, prefs.dismissed])

  async function fix(list: Finding[]) {
    const deletes = list.filter((f) => f.deletes).map((f) => f.otherId)
    const updates: TxPatch[] = list.filter((f) => f.patch).map((f) => ({ id: f.keepId, set: f.patch as TxPatch['set'] }))
    try {
      const changes = await apply.mutateAsync({ deletes, updates })
      toast({
        message: list.length === 1 ? 'Corrigido.' : `${list.length} corrigidos.`, actionLabel: 'Desfazer',
        onAction: () => void revert.mutateAsync(changes).then(() => toast({ message: 'Correção desfeita.' }), () => toast({ message: 'Não foi possível desfazer.' })),
      })
    } catch {
      toast({ message: 'Não foi possível corrigir. Nada foi mudado.' })
    }
  }

  function texto(f: Finding): ReactNode {
    const keep = byId.get(f.keepId)
    const other = byId.get(f.otherId)
    if (!keep || !other) return null
    const nome = (t: ReviewTx) => displayName(t.description)
    if (f.kind === 'valor') return <>{nome(keep)} · {dm(keep.date)}: <Money cents={other.amountCents} className="num" /> (importação antiga) e <Money cents={keep.amountCents} className="num" /> (mais nova). Fica o mais novo.</>
    if (f.kind === 'estorno') return <>{nome(keep)}: entrada de <Money cents={keep.amountCents} className="num" /> em {dm(keep.date)} parece o estorno da compra de {dm(other.date)}. Vira Reembolso na categoria da compra.</>
    return <>“{nome(keep)}” (lançado à mão em {dm(keep.date)}) e “{nome(other)}” (do arquivo, {dm(other.date)}), <Money cents={keep.amountCents} className="num" />. Fica o seu, com data e dados do arquivo.</>
  }

  const revisao = (kind: Kind, title: string, desc: ReactNode, extra: ReactNode = null) => {
    const list = found[kind]
    const shown = open.has(kind)
    return (
      <Panel id={`revisao-${kind}`} title={title} icon="search">
        <p className="text-sm text-muted">{desc}</p>
        <div className="flex flex-wrap items-end gap-2">
          {extra}
          <Button variant="secondary" onClick={() => setOpen((o) => new Set(o).add(kind))}>Procurar</Button>
        </div>
        {shown && (list.length === 0 ? <Vazio icon="check">Nada para corrigir.</Vazio> : (
          <>
            <ul className="flex flex-col divide-y divide-line">
              {list.map((f) => (
                <li key={f.key} className="flex flex-col gap-2 py-2 text-sm">
                  <p>{texto(f)}</p>
                  <span className="flex flex-wrap gap-2">
                    <Button className="px-4" disabled={apply.isPending} onClick={() => void fix([f])}>Corrigir</Button>
                    <Button variant="ghost" className="px-3" onClick={() => prefs.dismiss(f.key)}>Não é</Button>
                  </span>
                </li>
              ))}
            </ul>
            {list.length > 1 && <Button className="w-fit" disabled={apply.isPending} onClick={() => void fix(list)}>Corrigir todos ({list.length})</Button>}
          </>
        ))}
      </Panel>
    )
  }

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      {padroes}
      {revisao('valor', 'Valores que mudaram', 'O mesmo lançamento que entrou duas vezes, por arquivos diferentes, com alguns centavos de diferença (últimos 12 meses).')}
      {revisao('estorno', 'Estornos que demoraram', 'Entrada com o mesmo valor de uma compra da mesma loja que entrou como receita (últimos 12 meses).',
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium">Até quantos dias depois da compra</span>
          <input className={input} inputMode="numeric" value={refundDays} onChange={(e) => setRefundDays(e.target.value)} /></label>)}
      {revisao('mao', 'Lançados à mão repetidos', 'Compra que você lançou à mão e que também entrou por um arquivo, com o mesmo valor.',
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium">Revisar os últimos (meses)</span>
          <input className={input} inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} /></label>)}
    </div>
  )
}
