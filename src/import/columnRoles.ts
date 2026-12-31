/** O que é cada coluna do CSV/Excel: liga a tela "O que é cada coluna?" ao modelo (só posições). Pura. */
import type { CsvTemplate } from './csv'

export type ColumnRole = 'date' | 'description' | 'amount' | 'debit' | 'credit' | 'skip'

export const ROLE_LABEL: Record<ColumnRole, string> = {
  date: 'Data', description: 'Descrição', amount: 'Valor', debit: 'Débito (saída)', credit: 'Crédito (entrada)', skip: 'Não importar',
}

/** Papéis únicos (só uma coluna cada) conforme o jeito do valor. Coluna −1 = ainda não escolhida. */
const unique = (t: CsvTemplate): { role: ColumnRole; key: 'dateColumn' | 'amountColumn' | 'debitColumn' | 'creditColumn' }[] => [
  { role: 'date', key: 'dateColumn' },
  ...(t.amountMode === 'single'
    ? [{ role: 'amount' as const, key: 'amountColumn' as const }]
    : [{ role: 'debit' as const, key: 'debitColumn' as const }, { role: 'credit' as const, key: 'creditColumn' as const }]),
]

export function rolesFor(t: CsvTemplate): ColumnRole[] {
  return t.amountMode === 'single' ? ['date', 'description', 'amount', 'skip'] : ['date', 'description', 'debit', 'credit', 'skip']
}

export function roleOf(t: CsvTemplate, column: number): ColumnRole {
  for (const u of unique(t)) if (t[u.key] === column) return u.role
  return t.descriptionColumns.includes(column) ? 'description' : 'skip'
}

/** Dá um papel à coluna: um papel único sai da coluna antiga; o que a coluna tinha antes fica faltando. */
export function setRole(t: CsvTemplate, column: number, role: ColumnRole): CsvTemplate {
  const next: CsvTemplate = { ...t, descriptionColumns: t.descriptionColumns.filter((c) => c !== column) }
  for (const u of unique(t)) if (next[u.key] === column) next[u.key] = -1
  const target = unique(t).find((u) => u.role === role)
  if (target) next[target.key] = column
  else if (role === 'description') next.descriptionColumns = [...next.descriptionColumns, column].sort((a, b) => a - b)
  return next
}

/** Nomes dos papéis que ainda não têm coluna (a leitura precisa de todos). */
export function missingRoles(t: CsvTemplate): string[] {
  const out = unique(t).filter((u) => t[u.key] < 0).map((u) => ROLE_LABEL[u.role])
  if (t.descriptionColumns.length === 0) out.splice(1, 0, 'Descrição')
  return out
}
