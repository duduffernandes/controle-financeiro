/** Textos e contas da tela Importar arquivo (origem, resumo do Conferir, "Aprendi com esta importação"). Pura. */
import { formatDateBR, todayInSaoPaulo, type IsoDate } from '../lib/dates'
import { monthOf, shiftMonth } from '../lib/months'
import { applyRules } from '../import/classify'
import type { ReviewRow } from '../import/plan'
import { staleImportDays } from './accountsView'
import { cutoffDate } from './average'
import { lastClosing } from './importReminders'

const ddmm = (d: IsoDate) => formatDateBR(d).slice(0, 5)

export type SourceInfo =
  | { kind: 'account'; lastImportAt: string | null }
  | { kind: 'card'; closingDay: number; lastImportAt: string | null; lastPeriodEnd: IsoDate | null }

/** "último extrato 28/12 · 30 dias" (conta) ou "fatura fechou 20/12" / "fatura fecha 05/01" (cartão). */
export function sourceHint(s: SourceInfo, today: IsoDate): string {
  if (s.kind === 'account') {
    if (!s.lastImportAt) return 'nenhuma importação ainda'
    const stale = staleImportDays(s.lastImportAt, today)
    return `último extrato ${ddmm(todayInSaoPaulo(new Date(s.lastImportAt)))}${stale ? ` · ${stale} dias` : ''}`
  }
  const closed = lastClosing(s.closingDay, today)
  const importedAfter = s.lastImportAt !== null && (todayInSaoPaulo(new Date(s.lastImportAt)) > closed || (s.lastPeriodEnd !== null && s.lastPeriodEnd >= closed))
  if (s.lastImportAt && !importedAfter) return `fatura fechou ${ddmm(closed)}`
  const here = cutoffDate(monthOf(today), s.closingDay)
  return `fatura fecha ${ddmm(here >= today ? here : cutoffDate(shiftMonth(monthOf(today), 1), s.closingDay))}`
}

interface SummaryRow { row: { signedCents: number }; status: { kind: string }; include: boolean; action: 'insert' | 'link' }

/** Resumo da importação: entradas e saídas somam só o que vai entrar como lançamento novo. */
export function reviewSummary(rows: readonly SummaryRow[], plan: { inserts: number; links: number; noCategory: number }) {
  const entering = rows.filter((r) => r.include && r.action === 'insert')
  return {
    entering: plan.inserts,
    existing: rows.filter((r) => r.status.kind === 'duplicate').length,
    similar: rows.filter((r) => r.status.kind === 'match').length,
    noCategory: plan.noCategory,
    outCents: entering.filter((r) => r.row.signedCents < 0).reduce((s, r) => s - r.row.signedCents, 0),
    inCents: entering.filter((r) => r.row.signedCents > 0).reduce((s, r) => s + r.row.signedCents, 0),
  }
}

/** Das sugestões de regra, só as de lojas que vieram neste arquivo. */
export function learnedSuggestions<T extends { pattern: string; categoryId: string; scope: 'personal' | 'household' | null }>(
  suggestions: readonly T[], descriptions: readonly string[],
): T[] {
  return suggestions.filter((s) => descriptions.some((d) => applyRules(d, [{ pattern: s.pattern, categoryId: s.categoryId, scope: s.scope }]) !== null))
}

type SectionRow = Pick<ReviewRow, 'include' | 'categoryId' | 'kind'> & {
  section?: ReviewRow['section']; decision?: ReviewRow['decision']; row: { signedCents: number }
  /** Já no app com algo mudado pela pessoa */
  edited?: boolean
}

/**
 * Números da barra do Conferir. `missingOpen` = "sumiu do arquivo" ainda sem resposta (também são dúvidas).
 * Saídas/entradas e "sem categoria" contam só os Novos marcados.
 */
export function sectionSummary(rows: readonly SectionRow[], missingOpen = 0) {
  const by = (s: string) => rows.filter((r) => (r.section ?? 'new') === s)
  const doubts = by('doubt')
  const fresh = by('new')
  const marked = fresh.filter((r) => r.include && r.kind !== 'ignore')
  const needsCat = (r: SectionRow) => r.categoryId === null && (r.kind === 'expense' || r.kind === 'income' || r.kind === 'refund')
  return {
    total: rows.length,
    doubts: doubts.length + missingOpen,
    open: doubts.filter((r) => !r.decision).length + missingOpen,
    fresh: fresh.length,
    marked: marked.length,
    existing: by('existing').length,
    edited: by('existing').filter((r) => r.edited).length,
    outCents: marked.filter((r) => r.row.signedCents < 0).reduce((s, r) => s - r.row.signedCents, 0),
    inCents: marked.filter((r) => r.row.signedCents > 0).reduce((s, r) => s + r.row.signedCents, 0),
    noCategory: marked.filter(needsCat).length,
  }
}
