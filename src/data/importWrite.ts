import type { SupabaseClient } from '@supabase/supabase-js'
import { TABLES } from '../backup/format'
import type { PlanCounts, PlannedInsert, TxPatch } from '../import/plan'

export interface ImportWrite {
  batch: {
    account_id: string | null; card_id: string | null; format: 'ofx' | 'csv' | 'pdf' | 'xlsx'; bank: string | null
    period_start: string | null; period_end: string | null; file_name: string | null
  }
  inserts: PlannedInsert[]
  /** Mudanças em lançamentos que já existem (ligar o manual, valor ajustado, categoria mudada no Já no app) */
  updates: TxPatch[]
  /** "Sumiu do arquivo" que a pessoa mandou apagar */
  deletes: string[]
  counts: PlanCounts
}

/** Registro para o Desfazer: valores de ANTES (lidos do banco na hora) ou a linha inteira apagada. */
export type ChangeRecord =
  | { op: 'update'; id: string; before: Record<string, unknown> }
  | { op: 'delete'; row: Record<string, unknown> }

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- o cliente do app (esquema financas) e o dos testes
type Db = SupabaseClient<any, any, any>

const TX_COLUMNS = TABLES.transactions.join(', ')
const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message) }

/** Muda um lançamento guardando antes o que ele tinha nas colunas mudadas. */
async function updateOne(db: Db, u: TxPatch, changes: ChangeRecord[]): Promise<boolean> {
  const keys = Object.keys(u.set)
  if (keys.length === 0) return false
  const { data: before, error: eb } = await db.from('transactions').select(keys.join(', ')).eq('id', u.id).maybeSingle<Record<string, unknown>>()
  fail(eb)
  if (!before) return false
  const { error } = await db.from('transactions').update(u.set).eq('id', u.id)
  fail(error)
  changes.push({ op: 'update', id: u.id, before })
  return true
}

/** Apaga um lançamento guardando a linha inteira (para reinserir no Desfazer). */
async function deleteOne(db: Db, id: string, changes: ChangeRecord[]): Promise<boolean> {
  const { data: row, error: er } = await db.from('transactions').select(TX_COLUMNS).eq('id', id).maybeSingle<Record<string, unknown>>()
  fail(er)
  if (!row) return false
  const { error } = await db.from('transactions').delete().eq('id', id)
  fail(error)
  changes.push({ op: 'delete', row })
  return true
}

/** Volta as mudanças, da última para a primeira. */
export async function revertChanges(db: Db, changes: readonly ChangeRecord[]) {
  for (const c of [...changes].reverse()) {
    if (c.op === 'update') {
      const { error: eu } = await db.from('transactions').update(c.before).eq('id', c.id)
      fail(eu)
    } else {
      // Quem reinsere é o dono: o banco preenche a casa e confere tudo de novo
      const row = { ...c.row }
      delete row.owner_id
      const { error: ei } = await db.from('transactions').insert(row)
      fail(ei)
    }
  }
}

/**
 * Correções das revisões de Ajustes → Importação: APAGA primeiro (o importado repetido tem a mesma marca que o
 * manual vai receber) e depois muda. Devolve o que mudou, para o "Desfazer".
 */
export async function applyFixes(db: Db, fix: { deletes: string[]; updates: TxPatch[] }): Promise<ChangeRecord[]> {
  const changes: ChangeRecord[] = []
  try {
    for (const id of fix.deletes) await deleteOne(db, id, changes)
    for (const u of fix.updates) await updateOne(db, u, changes)
  } catch (e) {
    await revertChanges(db, changes).catch(() => undefined)
    throw e
  }
  return changes
}

/**
 * Grava uma importação conferida. O lote SEMPRE fica (mesmo com 0 novos). O lançamento manual ligado não recebe o
 * lote (o lote apaga em cascata): o que mudou nele vai em `changes`, para o Desfazer voltar como era.
 */
export async function runImport(db: Db, plan: ImportWrite) {
  const { data: batch, error: e1 } = await db.from('import_batches').insert({
    ...plan.batch, file_name: plan.batch.file_name?.slice(0, 120) || null,
    row_count: 0, new_count: 0, existing_count: plan.counts.existing, changed_count: plan.counts.changed,
    doubt_count: plan.counts.doubts, pending_count: plan.counts.pending,
  }).select('id').single<{ id: string }>()
  fail(e1)
  if (!batch) throw new Error('Lote não criado')
  const changes: ChangeRecord[] = []
  let inserted = 0
  let updated = 0
  let deleted = 0
  try {
    for (let i = 0; i < plan.inserts.length; i += 500) {
      const chunk = plan.inserts.slice(i, i + 500).map((r) => ({ ...r, import_batch_id: batch.id }))
      const { data, error } = await db.from('transactions')
        .upsert(chunk, { onConflict: 'owner_id,fingerprint', ignoreDuplicates: true }).select('id')
      fail(error)
      inserted += data?.length ?? 0
    }
    for (const u of plan.updates) { if (await updateOne(db, u, changes)) updated++ }
    for (const id of plan.deletes) { if (await deleteOne(db, id, changes)) deleted++ }
  } finally {
    // Mesmo se algo falhar no meio, o lote guarda o que chegou a mudar (o Desfazer consegue voltar)
    await db.from('import_batches').update({
      row_count: inserted, new_count: inserted, changed_count: changes.length, changes,
    }).eq('id', batch.id)
  }
  return { batchId: batch.id, inserted, skipped: plan.inserts.length - inserted, updated, deleted, counts: plan.counts }
}

/** Desfaz: volta cada mudança (da última para a primeira), reinsere os apagados e apaga o lote (os novos vão junto). */
export async function undoImport(db: Db, batchId: string) {
  const { data, error } = await db.from('import_batches').select('changes').eq('id', batchId).maybeSingle<{ changes: ChangeRecord[] }>()
  fail(error)
  await revertChanges(db, data?.changes ?? [])
  const { error: ed } = await db.from('import_batches').delete().eq('id', batchId)
  fail(ed)
}
