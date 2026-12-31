import { useMemo } from 'react'
import { toTx, useCards, useCategoryRules, useTransactions, type TxRow } from '../../data/finance'
import { useHomePrefs } from '../../data/homePrefs'
import { usePeople, type PersonRow } from '../../data/people'
import { txMonthFor } from '../../domain/installmentView'
import { personHistory, receivableByPerson, suggestPersonRules, type PersonMonth, type ReceivableTx } from '../../domain/receivables'
import type { YearMonth } from '../../lib/months'

export interface PessoaAReceber { person: PersonRow; m: PersonMonth }

/** Dados do "A receber" de quem está logado (sempre os próprios, nunca os do outro membro). */
export function useAReceber(meId: string | null, month: YearMonth) {
  const txs = useTransactions(meId)
  const cards = useCards(meId)
  const people = usePeople(meId)
  const monthOfTx = useMemo(() => {
    const f = txMonthFor((cards.data ?? []).map((c) => ({ id: c.id, closingDay: c.closing_day, dueDay: c.due_day })))
    return (t: ReceivableTx) => f(t as Parameters<typeof f>[0])
  }, [cards.data])
  const rows = useMemo(() => (txs.data ?? []).filter((t) => t.person_id !== null), [txs.data])
  const asTx = useMemo(() => rows.map((r) => ({ row: r, tx: toTx(r) })), [rows])
  const byPerson = useMemo(() => receivableByPerson(asTx.map((x) => x.tx), month, monthOfTx), [asTx, month, monthOfTx])
  const list: PessoaAReceber[] = useMemo(() => (people.data ?? [])
    .map((person) => ({ person, m: byPerson.get(person.id) }))
    .filter((x): x is PessoaAReceber => x.m !== undefined && (x.m.status !== 'empty' || x.m.count > 0)),
  [people.data, byPerson])
  const totalOpen = list.reduce((s, x) => s + Math.max(0, x.m.due), 0)
  const owing = list.filter((x) => x.m.due > 0)
  /** Gastos (com a linha original) e recebimentos do mês de uma pessoa */
  const detail = (personId: string) => {
    const mine = asTx.filter((x) => x.tx.personId === personId)
    const items = mine.filter((x) => (x.tx.kind === 'expense' || x.tx.kind === 'refund') && monthOfTx(x.tx) === month)
      .sort((a, b) => a.tx.date.localeCompare(b.tx.date))
    const receipts = mine.filter((x) => x.tx.kind === 'settlement' && x.tx.date.slice(0, 7) === month)
      .sort((a, b) => a.tx.date.localeCompare(b.tx.date))
    return { items, receipts }
  }
  /** Últimos 12 meses da pessoa (até o mês aberto) */
  const history = (personId: string) => personHistory(asTx.map((x) => x.tx), personId, month, monthOfTx)
  // "Sempre da X nesta loja?" (dispensa: `pessoa-regra:<padrão>`)
  const rules = useCategoryRules(meId)
  const prefs = useHomePrefs()
  const ruleSuggestions = useMemo(() => {
    const active = new Set((people.data ?? []).filter((p) => !p.archived).map((p) => p.id))
    const ignored = new Set([...prefs.dismissed].filter((k) => k.startsWith('pessoa-regra:')).map((k) => k.slice('pessoa-regra:'.length)))
    const asRules = (rules.data ?? []).map((r) => ({ pattern: r.pattern, categoryId: r.category_id, scope: r.scope, kind: r.kind, personId: r.person_id, renameTo: r.rename_to }))
    return suggestPersonRules((txs.data ?? []).map((t) => ({ description: t.description, kind: t.kind, scope: t.scope, personId: t.person_id, personCents: t.person_cents })), asRules, ignored)
      .filter((x) => active.has(x.personId))
  }, [txs.data, rules.data, people.data, prefs.dismissed])
  /** Regra que já existe para o padrão (a sugestão só acrescenta a pessoa, mantendo categoria e tipo) */
  const ruleFor = (pattern: string) => (rules.data ?? []).find((r) => r.pattern === pattern) ?? null
  return {
    history, ruleSuggestions, ruleFor, dismissRule: (pattern: string) => prefs.dismiss(`pessoa-regra:${pattern}`),
    loading: txs.isPending || people.isPending || cards.isPending,
    error: txs.isError || people.isError,
    people: people.data ?? [], list, totalOpen, owing, detail,
  }
}
export type AReceberData = ReturnType<typeof useAReceber>
export type LinhaAReceber = { row: TxRow; tx: ReturnType<typeof toTx> }
