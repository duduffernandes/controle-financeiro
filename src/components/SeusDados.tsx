import { useState, type ChangeEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { parseBackup, TABLE_LABEL, TABLE_ORDER, transactionsCsv, type Backup, type RestorePlan } from '../backup/format'
import { deleteMyData, exportBackup, previewRestore, runRestore } from '../backup/io'
import { supabase } from '../lib/supabase'
import { todayInSaoPaulo } from '../lib/dates'
import { useToast } from './Toast'
import { Button, Field, Notice, Section } from './ui'

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function SeusDados({ meId }: { meId: string }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [restore, setRestore] = useState<{ backup: Backup; plan: RestorePlan } | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const date = todayInSaoPaulo()

  async function guard(label: string, fn: () => Promise<void>) {
    setBusy(label)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo deu errado.')
    } finally {
      setBusy(null)
    }
  }

  const exportJson = () => guard('json', async () => {
    const b = await exportBackup(supabase, meId)
    download(`controle-financeiro-copia-${date}.json`, JSON.stringify(b, null, 1), 'application/json')
    toast({ message: 'Cópia baixada.' })
  })

  const exportCsv = () => guard('csv', async () => {
    const b = await exportBackup(supabase, meId)
    const cat = new Map(b.data.categories.map((c) => [String(c.id), String(c.name)]))
    const src = new Map([...b.data.accounts, ...b.data.cards].map((s) => [String(s.id), String(s.nickname)]))
    const csv = transactionsCsv(b.data.transactions, {
      category: (id) => (id ? cat.get(id) ?? '' : ''),
      source: (r) => src.get(String(r.card_id ?? r.account_id ?? '')) ?? '',
    })
    download(`lancamentos-${date}.csv`, csv, 'text/csv;charset=utf-8')
    toast({ message: 'Planilha baixada.' })
  })

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    await guard('ler', async () => {
      if (file.size > 50 * 1024 * 1024) throw new Error('Arquivo grande demais (máximo 50 MB).')
      const parsed = parseBackup(await file.text())
      if (!parsed.ok) throw new Error(parsed.error)
      if (parsed.backup.ownerId !== meId) throw new Error('Esta cópia é de outra pessoa. Cada um restaura a própria cópia, no próprio login.')
      setRestore({ backup: parsed.backup, plan: await previewRestore(supabase, meId, parsed.backup) })
    })
  }

  const doRestore = () => guard('restaurar', async () => {
    if (!restore) return
    const n = await runRestore(supabase, restore.plan, (msg) => setBusy(msg))
    setRestore(null)
    await qc.invalidateQueries()
    toast({ message: n === 0 ? 'Nada a restaurar: já estava tudo aqui.' : `${n} itens restaurados.` })
  })

  const doDelete = () => guard('excluir', async () => {
    await deleteMyData(supabase, meId)
    setDeleting(false)
    setConfirmText('')
    await qc.invalidateQueries()
    toast({ message: 'Seus dados pessoais foram excluídos.' })
  })

  const toInsert = restore ? TABLE_ORDER.map((t) => [t, restore.plan.insert[t].length] as const).filter(([, n]) => n > 0) : []

  return (
    <Section title="Seus dados" id="seus-dados">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          O arquivo é gerado aqui no aparelho e baixado direto para você: não passa por nenhum outro lugar.
          Ele contém seus dados financeiros; guarde em lugar seguro e não mande por e-mail ou mensagem sem necessidade.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void exportJson()} disabled={busy !== null}>{busy === 'json' ? 'Preparando…' : 'Baixar cópia completa (JSON)'}</Button>
          <Button variant="secondary" onClick={() => void exportCsv()} disabled={busy !== null}>{busy === 'csv' ? 'Preparando…' : 'Baixar lançamentos (planilha CSV)'}</Button>
        </div>
        <p className="text-sm text-muted">
          O JSON serve para restaurar. O CSV abre no Excel ou no Planilhas Google (separado por ponto e vírgula, valores com vírgula).
        </p>

        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <h3 className="font-semibold">Restaurar de uma cópia</h3>
          <p className="text-sm text-muted">Só acrescenta o que falta. Não apaga nem altera nada que já está aqui, e não duplica.</p>
          <label className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-lg border border-line bg-card px-4 font-medium focus-within:outline-2">
            Escolher arquivo .json
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void onFile(e)} disabled={busy !== null} />
          </label>
          {restore && (
            <div className="flex flex-col gap-2 rounded-3xl bg-card shadow-[var(--shadow-soft)] p-4" role="region" aria-label="Prévia da restauração">
              <p className="text-sm">Cópia de {new Date(restore.backup.exportedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.</p>
              {toInsert.length === 0 && restore.plan.newCategories.length === 0 ? (
                <Notice tone="ok">Já está tudo aqui. Nada a restaurar.</Notice>
              ) : (
                <ul className="list-disc pl-5 text-sm">
                  {restore.plan.newCategories.length > 0 && <li>categorias novas: {restore.plan.newCategories.length}</li>}
                  {toInsert.map(([t, n]) => <li key={t}>{TABLE_LABEL[t]}: {n}</li>)}
                </ul>
              )}
              {restore.plan.skipped > 0 && <p className="text-sm text-muted">{restore.plan.skipped} itens já existiam e ficam como estão.</p>}
              <div className="flex gap-2">
                {(toInsert.length > 0 || restore.plan.newCategories.length > 0) && (
                  <Button onClick={() => void doRestore()} disabled={busy !== null}>{busy && busy !== 'ler' ? busy : 'Restaurar'}</Button>
                )}
                <Button variant="secondary" onClick={() => setRestore(null)} disabled={busy !== null}>Cancelar</Button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <h3 className="font-semibold">Excluir meus dados</h3>
          <p className="text-sm text-muted">
            Apaga seus lançamentos (inclusive os marcados como Casa, que somem da Casa também), contas, cartões,
            importações, regras e o seu planejamento pessoal. O que é da Casa no Planejamento e os Pix de acerto ficam.
            Seu login continua. <strong>Baixe uma cópia antes.</strong>
          </p>
          {!deleting ? (
            <Button variant="secondary" className="w-fit" onClick={() => setDeleting(true)}>Excluir meus dados…</Button>
          ) : (
            <div className="flex flex-col gap-2 rounded-xl border border-bad p-4">
              <Field label='Para confirmar, digite EXCLUIR' value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
              <div className="flex gap-2">
                <Button variant="danger" onClick={() => void doDelete()} disabled={confirmText.trim() !== 'EXCLUIR' || busy !== null}>
                  {busy === 'excluir' ? 'Excluindo…' : 'Excluir definitivamente'}
                </Button>
                <Button variant="secondary" onClick={() => { setDeleting(false); setConfirmText('') }}>Cancelar</Button>
              </div>
            </div>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      </div>
    </Section>
  )
}
