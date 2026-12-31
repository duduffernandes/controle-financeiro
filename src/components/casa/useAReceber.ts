import { useMemo } from 'react'
import { toTx, useCards, useTransactions, type TxRow } from '../../data/finance'
import { usePeople, type PersonRow } from '../../data/people'
import { txMonthFor } from '../../domain/installmentView'
import { receivableByPerson, type PersonMonth, type ReceivableTx } from '../../domain/receivables'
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
  return {
    loading: txs.isPending || people.isPending || cards.isPending,
    error: txs.isError || people.isError,
    people: people.data ?? [], list, totalOpen, owing, detail,
  }
}
export type AReceberData = ReturnType<typeof useAReceber>
export type LinhaAReceber = { row: TxRow; tx: ReturnType<typeof toTx> }
