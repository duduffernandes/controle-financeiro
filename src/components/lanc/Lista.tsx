import { Link } from 'react-router'
import type { TxRow } from '../../data/finance'
import { toTx } from '../../data/finance'
import { dayTotal, type Origin } from '../../domain/ledgerView'
import { KIND_LABEL } from '../../lib/labels'
import { CategoryIcon } from '../CategoryIcon'
import { Money } from '../Money'
import { SwipeRow, type SwipeAction } from './SwipeRow'
import type { InstallmentInfo } from '../../domain/installmentView'
import type { PersonRow } from '../../data/people'
import { SeloPessoa } from './DeQuem'
import { EtiquetaTipo, SeloParcela, TotalCompra, nomeDoLancamento } from './Parcela'

const MES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const daysAgo = (date: string, today: string) => Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86_400_000)

/** Celular: "Hoje, 22 dez", "Ontem, 21 dez" ou "20 dez" (só a 1ª letra maiúscula). */
export function dayHeader(date: string, today: string): string {
  const base = `${Number(date.slice(8, 10))} ${(MES[Number(date.slice(5, 7)) - 1] ?? '').toLowerCase()}`
  const diff = daysAgo(date, today)
  return diff === 0 ? `Hoje, ${base}` : diff === 1 ? `Ontem, ${base}` : base
}
/** Computador: "Hoje · terça, 29/12", "Domingo, 27/12". */
export function dayTitle(date: string, today: string): string {
  const week = SEMANA[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? ''
  const dm = `${date.slice(8, 10)}/${date.slice(5, 7)}`
  const diff = daysAgo(date, today)
  if (diff === 0) return `Hoje · ${week}, ${dm}`
  if (diff === 1) return `Ontem · ${week}, ${dm}`
  return `${week.charAt(0).toUpperCase()}${week.slice(1)}, ${dm}`
}

export function signedAmount(t: TxRow): number {
  if (t.kind === 'income' || t.kind === 'refund' || (t.kind === 'settlement' && t.direction === 'in')) return t.amount_cents
  return -t.amount_cents
}
const categorized = (t: TxRow) => t.kind === 'expense' || t.kind === 'refund' || t.kind === 'income'
const spend = (t: TxRow) => t.kind === 'expense' || t.kind === 'refund'

export interface ListaProps {
  byDate: [string, TxRow[]][]
  today: string
  origin: Origin
  /** Conta corrente: saldo no fim de cada dia */
  balances: Map<string, number>
  wide: boolean
  /** Caixas de seleção sempre à mostra (computador) */
  checkboxes: boolean
  selecting: boolean
  selected: ReadonlySet<string>
  toggle: (id: string, on: boolean) => void
  /** Segurar o dedo: começa a seleção com esta linha */
  startSelect: ((id: string) => void) | null
  onOpen: (t: TxRow) => void
  swipeActions: (t: TxRow) => SwipeAction[]
  catName: (id: string | null) => string
  sourceLabel: (t: TxRow) => string
  /** Parcelas: quantas faltam, quando termina e o total da compra (por id do lançamento) */
  installments: ReadonlyMap<string, InstallmentInfo>
  /** "A receber": pessoas por id (selo "Da <pessoa>") */
  people?: ReadonlyMap<string, PersonRow>
}

function Valor({ t, origin }: { t: TxRow; origin: Origin }) {
  // Transferência e pagamento de fatura (fora de "Conta corrente") não são entrada nem saída
  if (t.kind === 'transfer' || (t.kind === 'card_payment' && origin !== 'account')) {
    return <span className="text-muted"><span className="sr-only">{t.kind === 'transfer' ? 'transferência de ' : 'pagamento de '}</span><Money cents={t.amount_cents} className="font-semibold" /></span>
  }
  return <Money cents={signedAmount(t)} signed className="font-bold" />
}


/** Lançamentos agrupados por dia (total do dia e, na conta corrente, o saldo do fim do dia). */
export function Lista(p: ListaProps) {
  // Tabela que se ajusta ao espaço (02/01/27): estreita (notebook menor, letra Maior) = Categoria e Conta embaixo da descrição
  const cols = 'grid grid-cols-[minmax(0,1fr)_6rem_9rem] @3xl:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)_minmax(0,1.1fr)_5.5rem_8rem] items-center gap-3'
  return (
    <div className={p.wide ? '@container overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]' : ''}>
      {p.wide && (
        <div aria-hidden="true" className={`flex items-center border-b border-line bg-card2/60 py-2.5 text-xs font-bold text-muted ${p.checkboxes ? '' : 'pl-4'}`}>
          {p.checkboxes && <span className="w-11 shrink-0" />}
          <span className={`${cols} flex-1 pr-4`}><span className="pl-12">Descrição</span><span className="hidden @3xl:block">Categoria</span><span className="hidden @3xl:block">Conta / cartão</span><span>Pessoal / Casa</span><span className="text-right">Valor</span></span>
        </div>
      )}
      <ol className={p.wide ? '' : 'flex flex-col gap-4'}>
        {p.byDate.map(([date, items]) => (
          <li key={date}>
            <div className={p.wide ? 'flex items-baseline justify-between gap-2 border-b border-line bg-card2/40 px-4 py-2' : 'mb-1.5 flex items-baseline justify-between gap-2 px-1'}>
              <h2 className={p.wide ? 'text-sm font-bold' : 'text-xs font-bold tracking-wide text-muted'}>{p.wide ? dayTitle(date, p.today) : dayHeader(date, p.today)}</h2>
              <span className="flex items-baseline gap-2 text-xs font-semibold text-muted">
                <span>{p.wide ? 'Total do dia: ' : <span className="sr-only">Total do dia: </span>}<Money cents={dayTotal(items.map(toTx), p.origin)} signed /></span>
                {p.balances.has(date) && (
                  <><span aria-hidden="true">|</span><span className="font-medium">Saldo <Money cents={p.balances.get(date) ?? 0} className="font-semibold" /></span></>
                )}
              </span>
            </div>
            <ul className={p.wide ? 'divide-y divide-line' : 'divide-y divide-line overflow-hidden rounded-3xl bg-card shadow-[var(--shadow-soft)]'}>
              {items.map((t) => {
                const on = p.selected.has(t.id)
                const box = (p.checkboxes || p.selecting) && (
                  <input type="checkbox" className={`size-5 shrink-0 ${p.wide ? 'ml-4 mr-2' : 'ml-4'}`} aria-label={`Selecionar ${t.description}${t.notes ? ` — ${t.notes}` : ''}`}
                    checked={on} onChange={(e) => p.toggle(t.id, e.target.checked)} />
                )
                const open = (e: React.MouseEvent) => {
                  e.preventDefault()
                  if (p.selecting) p.toggle(t.id, !on)
                  else p.onOpen(t)
                }
                const nm = nomeDoLancamento(t.description)
                const info = p.installments.get(t.id)
                const name = (
                  <span className={`font-semibold ${t.notes || !p.wide ? 'line-clamp-2 break-words' : 'block truncate'}`}>
                    {nm.name}{nm.city && <span className="text-sm font-normal text-muted"> · {nm.city}</span>}
                    {t.notes && <span className="font-semibold text-brand"> — {t.notes}</span>}
                    {t.needs_review && !p.wide && <span className="ml-1.5 inline-block rounded-full bg-warn-bg px-1.5 text-xs font-semibold text-warn">A revisar</span>}
                  </span>
                )
                // No computador o nome é cortado numa linha: o selo vai embaixo para não sumir junto
                const revisar = t.needs_review && p.wide && <span className="mt-0.5 inline-block rounded-full bg-warn-bg px-1.5 text-xs font-semibold text-warn">A revisar</span>
                const original = nm.showOriginal && <span className="mt-0.5 block truncate text-xs text-muted">{t.description}</span>
                const selo = info ? <SeloParcela info={info} today={p.today} /> : t.installment_total
                  ? <span className="mt-1 block text-xs text-muted">Parcela {t.installment_number} de {t.installment_total}</span> : null
                const pessoa = t.person_id ? <SeloPessoa t={t} person={p.people?.get(t.person_id)} /> : null
                const cat = categorized(t) ? p.catName(t.category_id) : KIND_LABEL[t.kind]
                return (
                  <SwipeRow key={t.id} actions={p.wide ? [] : p.swipeActions(t)} className={on ? 'bg-card2' : ''}
                    {...(p.startSelect && !p.selecting ? { onLongPress: () => p.startSelect?.(t.id) } : {})}>
                    {box}
                    {p.wide ? (
                      <Link to={`/lancamentos/${t.id}`} onClick={open} className={`${cols} min-h-14 flex-1 py-2 pr-4 hover:bg-card2 ${p.checkboxes ? '' : 'pl-4'}`}>
                        <span className="flex min-w-0 items-center gap-3">
                          <CategoryIcon categoryId={categorized(t) ? t.category_id : null} size={36} />
                          <span className="min-w-0">{name}{original}{revisar}
                            <span className="mt-0.5 block truncate text-sm text-muted @3xl:hidden">{cat}{' · '}{p.sourceLabel(t)}{t.outside_average ? ' · Fora da média' : ''}</span>
                            {selo}{pessoa}</span>
                        </span>
                        <span className="hidden truncate text-sm text-muted @3xl:block">{cat}{t.outside_average ? ' · Fora da média' : ''}</span>
                        <span className="hidden text-sm text-muted @3xl:line-clamp-2">{p.sourceLabel(t)}</span>
                        <span><EtiquetaTipo t={t} /></span>
                        <span className="text-right"><Valor t={t} origin={p.origin} />{info && <TotalCompra info={info} />}</span>
                      </Link>
                    ) : (
                      // Celular: ícone | nome e categoria | valor; selo da parcela e pessoa numa linha própria embaixo (02/01/27)
                      <Link to={`/lancamentos/${t.id}`} onClick={open} className="grid min-h-16 min-w-0 flex-1 grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 hover:bg-card2">
                        <CategoryIcon categoryId={categorized(t) ? t.category_id : null} size={40} />
                        <span className="min-w-0">
                          {name}
                          {original}
                          <span className="mt-0.5 block truncate text-sm text-muted">
                            {cat}{' · '}{p.sourceLabel(t)}
                            {t.outside_average ? ' · Fora da média' : ''}
                          </span>
                        </span>
                        <span className="flex flex-col items-end gap-1">
                          <Valor t={t} origin={p.origin} />
                          {info && <TotalCompra info={info} />}
                          {(t.scope === 'household' || !spend(t)) && <EtiquetaTipo t={t} />}
                        </span>
                        {(selo || pessoa) && <span className="col-span-2 col-start-2 min-w-0">{selo}{pessoa}</span>}
                      </Link>
                    )}
                  </SwipeRow>
                )
              })}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  )
}
