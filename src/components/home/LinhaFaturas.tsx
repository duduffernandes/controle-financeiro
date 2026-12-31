import { targetBar } from '../../domain/targetBar'
import { monthLabel } from '../../lib/months'
import type { Slide } from '../Carrossel'
import { Delta } from '../charts'
import { Icon } from '../icons'
import { Money } from '../Money'
import { BarraAlvo, Bloco, Caixa, LinhaInicio, Valor } from './Caixa'
import { CartaoDetalhes, useCardList } from './Painel'

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/** Linha "Faturas dos cartões": uma caixa por cartão e, com mais de um, o total. */
export function LinhaFaturas({ meId, today, at, isCurrent }: { meId: string; today: string; at: string; isCurrent: boolean }) {
  const { list, accounts, loading } = useCardList(meId, today, at, isCurrent)
  if (loading || list.length === 0) return null
  const slides: Slide[] = list.map(({ card, s, closed, open, chosen }) => {
    const owed = closed.reduce((t, i) => t + i.total - i.paid, 0)
    const max = s.history.length ? Math.max(...s.history.map((h) => h.total)) : null
    const paid = chosen !== null && chosen.total > 0 && chosen.paid >= chosen.total
    const best = card.closing_day >= 31 ? 1 : card.closing_day + 1
    return {
      key: card.id, name: card.nickname, node: (
        <Caixa id={`cx-cartao-${card.id}`} icon="card" title={`${card.nickname}${card.last4 ? ` •••${card.last4}` : ''}`}
          badge={<Delta vs={s.vs} goodWhen="down" compact />} detailsTitle={`Cartão ${card.nickname}`}
          details={<CartaoDetalhes card={card} s={s} closed={closed} open={open} accounts={accounts} isCurrent={isCurrent} />}>
          <div>
            <p className="mb-2 text-sm text-muted">{isCurrent ? 'Fatura aberta' : `Fatura de ${monthLabel(s.month).toLowerCase()}`}</p>
            <Valor cents={s.total} />
          </div>
          <BarraAlvo bar={targetBar(s.total, s.fullAverage, max)} label={`Fatura do ${card.nickname} contra a média e o máximo`} />
          {card.credit_limit_cents ? (
            <p className="text-xs text-muted">{Math.round((s.total / card.credit_limit_cents) * 100)}% do limite de <Money cents={card.credit_limit_cents} /></p>
          ) : null}
          {!isCurrent && chosen && chosen.total > 0 && (
            <p className={`text-sm font-semibold ${paid ? 'text-ok' : 'text-warn'}`}>{paid ? 'Paga' : <>Falta pagar <Money cents={chosen.total - chosen.paid} /></>}</p>
          )}
          {closed.length > 0 && (
            <p className="flex items-center gap-1.5 rounded-2xl bg-warn-bg px-3 py-2 text-sm text-ink">
              <Icon name="risk" size={16} className="shrink-0 text-warn" />
              <span>{closed.length === 1 ? 'Fatura fechada a pagar' : `${closed.length} faturas fechadas a pagar`}: <Money cents={owed} className="font-semibold" /></span>
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Bloco label="Fecha" text={ddmm(s.closing)} />
            <Bloco label="Vence" text={ddmm(s.due)} tone="warn" />
            <Bloco label="Melhor dia" text={`Dia ${best}`} tone="ok" />
          </div>
        </Caixa>
      ),
    }
  })
  if (list.length > 1) {
    const total = list.reduce((t, x) => t + x.s.total, 0)
    const firstClosed = list.find((x) => x.closed.length > 0)
    slides.push({ key: 'total', name: 'Total', node: (
      <Caixa id="cx-faturas-total" icon="receipt" title="Total das faturas">
        <div>
          <Valor cents={total} />
          <p className="mt-2 text-sm text-muted">{isCurrent ? 'em aberto' : `em ${monthLabel(list[0]?.s.month ?? '').toLowerCase()}`} nos {list.length} cartões</p>
        </div>
        {firstClosed?.closed[0] && (
          <p className="flex items-center gap-1.5 rounded-2xl bg-warn-bg px-3 py-2 text-sm text-ink">
            <Icon name="risk" size={16} className="shrink-0 text-warn" />
            <span>{firstClosed.card.nickname}: fatura fechada · Vence {ddmm(firstClosed.closed[0].due)}</span>
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {list.map((x) => <Bloco key={x.card.id} label={x.card.nickname} icon="card" cents={x.s.total} />)}
        </div>
      </Caixa>
    ) })
  }
  return <LinhaInicio id="linha-faturas" title="Faturas dos cartões" link={{ to: '/planejar?aba=parcelas', text: 'Ver parcelas e faturas' }} slides={slides} />
}
