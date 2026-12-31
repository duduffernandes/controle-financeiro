import type { SupabaseClient } from '@supabase/supabase-js'

// Aceita o cliente de qualquer schema.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any, any, any>
import { buildBackup, TABLE_ORDER, TABLES, planRestore, type Backup, type BackupData, type RestorePlan, type TableName } from './format'

type Row = Record<string, unknown>

/** Filtro de "o que é meu" por tabela (o banco já limita pelo RLS; aqui tiramos o que é de outra pessoa). */
function scoped(client: Client, t: TableName, me: string) {
  const q = client.from(t).select(TABLES[t].join(', '))
  switch (t) {
    case 'categories': case 'household_settlements': return q
    case 'expense_comments': return q.eq('author_id', me)
    case 'budgets': case 'bills': case 'goals': case 'bill_payments': case 'goal_contributions':
      return q.or(`owner_id.eq.${me},scope.eq.household`)
    case 'suggestion_actions': return q.eq('owner_id', me)
    default: return q.eq('owner_id', me)
  }
}

async function fetchAll(client: Client, t: TableName, me: string): Promise<Row[]> {
  const out: Row[] = []
  const page = 1000
  for (let from = 0; ; from += page) {
    const { data, error } = await scoped(client, t, me).order('id').range(from, from + page - 1)
    if (error) throw new Error(`Não foi possível ler ${t}.`)
    const rows = (data ?? []) as unknown as Row[]
    out.push(...rows)
    if (rows.length < page) break
  }
  return out
}

export async function fetchMyData(client: Client, me: string): Promise<BackupData> {
  const entries = await Promise.all(TABLE_ORDER.map(async (t) => [t, await fetchAll(client, t, me)] as const))
  return Object.fromEntries(entries) as BackupData
}

export async function exportBackup(client: Client, me: string): Promise<Backup> {
  return buildBackup(me, await fetchMyData(client, me), new Date())
}

/** Colunas que o servidor preenche sozinho (o cliente não manda). */
const SERVER_FILLED: Partial<Record<TableName, string[]>> = {
  expense_comments: ['author_id', 'created_at'],
  household_settlements: ['created_by'],
  bill_payments: ['created_by'],
  goal_contributions: ['created_by'],
}

export async function previewRestore(client: Client, me: string, backup: Backup): Promise<RestorePlan> {
  return planRestore(backup, await fetchMyData(client, me), me)
}

/** Grava o plano, tabela por tabela, em lotes. Para no primeiro erro e diz onde parou. */
export async function runRestore(client: Client, plan: RestorePlan, onProgress?: (msg: string) => void): Promise<number> {
  let total = 0
  const write = async (t: TableName, rows: Row[]) => {
    const skip = SERVER_FILLED[t] ?? []
    const clean = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !skip.includes(k))))
    for (let i = 0; i < clean.length; i += 500) {
      const { error } = await client.from(t).upsert(clean.slice(i, i + 500), { onConflict: 'id', ignoreDuplicates: true })
      if (error) throw new Error(`Parou em ${t}: ${error.message}`)
      total += Math.min(500, clean.length - i)
      onProgress?.(`${total} itens restaurados…`)
    }
  }
  if (plan.newCategories.length) {
    // Categoria é da casa: precisa do id da casa (o banco confere se a pessoa é membro)
    const { data: hh, error } = await client.from('households').select('id').limit(1).single<{ id: string }>()
    if (error || !hh) throw new Error('Parou em categorias: casa não encontrada.')
    await write('categories', plan.newCategories.map((c) => ({ ...c, household_id: hh.id })))
  }
  // Cartões antes das contas apontarem? Contas primeiro (cartão pode citar a conta de débito).
  for (const t of TABLE_ORDER) if (t !== 'categories' && plan.insert[t].length) await write(t, plan.insert[t])
  return total
}

/**
 * Exclui TODOS os dados pessoais de quem está usando: lançamentos (inclusive os marcados como Casa),
 * contas, cartões, importações, regras, modelos, itens pessoais de planejamento e decisões.
 * Itens da Casa criados no Planejar e os Pix de acerto ficam (são da casa).
 */
export async function deleteMyData(client: Client, me: string): Promise<void> {
  const steps: [string, () => PromiseLike<{ error: { message: string } | null }>][] = [
    ['decisões', () => client.from('suggestion_actions').delete().eq('owner_id', me)],
    ['preferências do Início', () => client.from('user_preferences').delete().eq('owner_id', me)],
    ['metas', () => client.from('goals').delete().eq('scope', 'personal').eq('owner_id', me)],
    ['contas a pagar', () => client.from('bills').delete().eq('scope', 'personal').eq('owner_id', me)],
    ['orçamentos', () => client.from('budgets').delete().eq('scope', 'personal').eq('owner_id', me)],
    ['entradas previstas', () => client.from('income_plans').delete().eq('owner_id', me)],
    ['regras', () => client.from('category_rules').delete().eq('owner_id', me)],
    ['modelos', () => client.from('import_templates').delete().eq('owner_id', me)],
    ['comentários', () => client.from('expense_comments').delete().eq('author_id', me)],
    ['lançamentos', () => client.from('transactions').delete().eq('owner_id', me)],
    ['importações', () => client.from('import_batches').delete().eq('owner_id', me)],
    ['cartões', () => client.from('cards').delete().eq('owner_id', me)],
    ['contas', () => client.from('accounts').delete().eq('owner_id', me)],
    ['pessoas (A receber)', () => client.from('people').delete().eq('owner_id', me)],
  ]
  for (const [label, run] of steps) {
    const { error } = await run()
    if (error) throw new Error(`Não foi possível excluir ${label}.`)
  }
}
