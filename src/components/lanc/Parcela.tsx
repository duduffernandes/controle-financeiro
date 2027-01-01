import type { InstallmentInfo } from '../../domain/installmentView'
import { cleanName } from '../../domain/cleanName'
import type { TxRow } from '../../data/finance'
import { monthOf, type YearMonth } from '../../lib/months'
import { Money } from '../Money'

const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
/** "mar/27" */
export const shortMonth = (m: YearMonth) => `${MES[Number(m.slice(5, 7)) - 1] ?? ''}/${m.slice(2, 4)}`

/** Selo da parcela: "Parcela 2 de 4" com o progresso, "Faltam 2 · Termina mar/27"; a última fica verde. */
export function SeloParcela({ info, today, compact = false }: { info: InstallmentInfo; today: string; compact?: boolean }) {
  if (info.isLast) {
    return (
      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-ok-bg px-2 py-0.5 text-xs font-bold text-ok">
        ✓ Última parcela{info.lastMonth === monthOf(today) ? ' · Termina este mês' : ` · ${info.number} de ${info.total}`}
      </span>
    )
  }
  const segs = Math.min(info.total, 12)
  const done = Math.round((info.number / info.total) * segs)
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl bg-[#f1e9fc] px-2 py-0.5 text-xs font-bold text-[#5a2fa8] dark:bg-[#2a2148] dark:text-[#c4b5fd]">
        <span className="whitespace-nowrap">Parcela {info.number} de {info.total}</span>
        {!compact && (
          <span aria-hidden="true" className="flex gap-0.5">
            {Array.from({ length: segs }, (_, i) => <span key={i} className={`h-1.5 w-2 rounded-full ${i < done ? 'bg-current' : 'bg-current opacity-25'}`} />)}
          </span>
        )}
      </span>
      <span className="text-xs text-muted">Faltam {info.left} · Termina {shortMonth(info.lastMonth)}</span>
    </span>
  )
}

/** "De R$ 714,00": valor da compra inteira, embaixo do valor da parcela. */
export function TotalCompra({ info }: { info: InstallmentInfo }) {
  return <span className="block text-xs font-semibold text-muted">De <Money cents={info.totalCents} /></span>
}

const KIND_TAG: Partial<Record<TxRow['kind'], [string, string]>> = {
  income: ['Entrada', 'bg-ok-bg text-ok'],
  transfer: ['Transferência', 'bg-card2 text-muted'],
  card_payment: ['Pagamento de fatura', 'bg-warn-bg text-warn'],
  settlement: ['Pix de acerto', 'bg-card2 text-brand'],
}

/** Coluna Pessoal / Casa: nos gastos mostra Pessoal ou Casa; nos outros tipos, o tipo (nunca fica em branco). */
export function EtiquetaTipo({ t }: { t: TxRow }) {
  if (t.kind === 'expense' || t.kind === 'refund') {
    return (
      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${t.scope === 'household' ? 'bg-ok-bg text-ok' : 'bg-card2 text-brand'}`}>
        {t.scope === 'household' ? 'Casa' : 'Pessoal'}
      </span>
    )
  }
  const tag = KIND_TAG[t.kind]
  return tag ? <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${tag[1]}`}>{tag[0]}</span> : null
}

/** Nome limpo + cidade em cinza; a descrição do extrato aparece pequena embaixo quando muda bastante. */
export function nomeDoLancamento(description: string) {
  const c = cleanName(description)
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
  return { ...c, showOriginal: c.changed && norm(c.name + (c.city ?? '')) !== norm(description) }
}

/** Janela do lançamento: a compra parcelada inteira, fatura por fatura. */
export function CompraParcelada({ info, today, card }: { info: InstallmentInfo; today: string; card: boolean }) {
  const now = monthOf(today)
  return (
    <section aria-labelledby="compra-parcelada" className="flex flex-col gap-2 rounded-2xl bg-card2 p-3">
      <h3 id="compra-parcelada" className="text-sm font-bold">Compra parcelada</h3>
      <p className="text-sm text-muted">Total <Money cents={info.totalCents} /> em {info.total}× · Esta é a parcela {info.number}</p>
      <ol className="divide-y divide-line">
        {info.parcels.map((p) => {
          const state = p.month < now ? ['Já faturada', 'bg-ok-bg text-ok'] : p.month === now ? [card ? 'Fatura deste mês' : 'Este mês', 'bg-warn-bg text-warn'] : ['Prevista', 'bg-card text-muted']
          return (
            <li key={p.number} className="flex min-h-10 items-center gap-3 text-sm">
              <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-extrabold ${p.number === info.number ? 'bg-brand text-brand-ink' : 'bg-card text-muted'}`}>{p.number}</span>
              <span className="min-w-0 flex-1">{card ? `Fatura de ${shortMonth(p.month)}` : shortMonth(p.month)}{!p.known && <span className="text-muted"> (estimada)</span>}</span>
              <Money cents={p.cents} className="whitespace-nowrap font-semibold" />
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${state[1]}`}>{state[0]}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
