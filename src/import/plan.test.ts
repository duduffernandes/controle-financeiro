import { describe, expect, it } from 'vitest'
import { buildPlan, buildReviewRows, existingForSource, sourceKey, type Source, type StoredTx } from './plan'
import { classifyRows, fingerprints } from './dedupe'
import { parseOfx } from './ofx'
import { OFX_SGML_BANK, OFX_XML_CARD } from './fixtures'
import { detectInstallment } from './installments'
import type { ParsedRow } from './types'

const A: Source = { type: 'account', id: 'acc-a' }
const C: Source = { type: 'card', id: 'card-c' }

async function review(rows: ParsedRow[], source: Source, existing: StoredTx[] = [], batches = new Map<string, string>()) {
  const fps = await fingerprints(rows, sourceKey(source))
  const statuses = classifyRows(rows, fps, existingForSource(existing, source, batches), rows.map((r) => detectInstallment(r.description)))
  return buildReviewRows({ rows, fingerprints: fps, statuses, source, rules: [], history: [], cardsPaidFromSource: ['card-c'] })
}

function stored(p: Partial<StoredTx>): StoredTx {
  return {
    id: 'x', ownerId: 'u', kind: 'expense', scope: 'personal', date: '2026-03-01', amountCents: 100, accountId: null, cardId: null,
    transferAccountId: null, direction: null, categoryId: null, description: 'x', installmentNumber: null, installmentTotal: null,
    outsideAverage: false, fingerprint: null, externalId: null, importBatchId: null, ...p,
  }
}

describe('plano de importação', () => {
  it('conta corrente: tipos, parcela, pagamento de fatura com o cartão sugerido', async () => {
    const r = await review(parseOfx(OFX_SGML_BANK).rows, A)
    expect(r.map((x) => x.kind)).toEqual(['expense', 'expense', 'income', 'card_payment', 'expense'])
    expect(r[4]?.installment).toEqual({ number: 3, total: 10 })
    const plan = buildPlan(r, A)
    expect(plan.errors).toEqual([])
    expect(plan.inserts).toHaveLength(5)
    expect(plan.inserts[3]).toMatchObject({ kind: 'card_payment', account_id: 'acc-a', card_id: 'card-c', amount_cents: 123456 })
    expect(plan.inserts[0]).toMatchObject({ kind: 'expense', account_id: 'acc-a', amount_cents: 4590, needs_review: true })
    expect(plan.inserts[4]).toMatchObject({ installment_number: 3, installment_total: 10 })
    // Valor sempre positivo; o tipo dá o sentido
    expect(plan.inserts.every((i) => i.amount_cents > 0)).toBe(true)
  })

  it('cartão: "pagamento recebido" fica fora por padrão; estorno vira refund no cartão', async () => {
    const r = await review(parseOfx(OFX_XML_CARD).rows, C)
    expect(r.map((x) => [x.kind, x.include])).toEqual([['expense', true], ['expense', true], ['ignore', false], ['refund', true]])
    const plan = buildPlan(r, C)
    expect(plan.inserts.map((i) => [i.kind, i.card_id, i.account_id])).toEqual([
      ['expense', 'card-c', null], ['expense', 'card-c', null], ['refund', 'card-c', null]])
  })

  it('transferência sem a outra conta escolhida: erro explicado, nada some', async () => {
    const row: ParsedRow = { line: 7, date: '2026-03-02', signedCents: -10000, description: 'TRANSF ENTRE CONTAS', externalId: null, original: 'TRANSF ENTRE CONTAS' }
    const r = await review([row], A)
    expect(buildPlan(r, A).errors).toEqual([{ line: 7, message: 'Escolha a outra conta da transferência.' }])
    const ok = buildPlan([{ ...r[0]!, counterpartId: 'acc-b' }], A) // eslint-disable-line @typescript-eslint/no-non-null-assertion
    expect(ok.inserts[0]).toMatchObject({ kind: 'transfer', account_id: 'acc-a', transfer_account_id: 'acc-b' })
    const inbound = buildPlan([{ ...r[0]!, counterpartId: 'acc-b', row: { ...row, signedCents: 10000 } }], A) // eslint-disable-line @typescript-eslint/no-non-null-assertion
    expect(inbound.inserts[0]).toMatchObject({ account_id: 'acc-b', transfer_account_id: 'acc-a' })
  })

  it('transferência já trazida pelo extrato da OUTRA conta não entra de novo', async () => {
    const row: ParsedRow = { line: 1, date: '2026-03-02', signedCents: 10000, description: 'TRANSF ENTRE CONTAS', externalId: null, original: '' }
    const fromB = stored({ id: 't1', kind: 'transfer', accountId: 'acc-b', transferAccountId: 'acc-a', amountCents: 10000, date: '2026-03-01', fingerprint: 'f'.repeat(64), importBatchId: 'lote-b' })
    const r = await review([row], A, [fromB], new Map([['lote-b', 'account:acc-b']]))
    expect(r[0]?.status).toMatchObject({ kind: 'duplicate', reason: 'other_side' })
    expect(r[0]?.include).toBe(false)
    // Mas uma transferência importada pela PRÓPRIA conta não é confundida com outra nova
    const r2 = await review([row], A, [fromB], new Map([['lote-b', 'account:acc-a']]))
    expect(r2[0]?.status.kind).toBe('new')
  })

  it('lançamento manual igual vira "vincular", sem criar outro', async () => {
    const rows = parseOfx(OFX_SGML_BANK).rows.slice(0, 1)
    const manual = stored({ id: 'm1', kind: 'expense', accountId: 'acc-a', amountCents: 4590, date: '2026-03-02', description: 'Padaria' })
    const r = await review(rows, A, [manual])
    expect(r[0]?.action).toBe('link')
    const plan = buildPlan(r, A)
    expect(plan.inserts).toEqual([])
    expect(plan.links).toEqual([{ id: 'm1', fingerprint: r[0]?.fingerprint, external_id: 'A001', original_description: 'PADARIA EXEMPLO' }])
  })

  it('gasto do cartão no extrato da conta não é contado: compras no cartão não aparecem para a conta', () => {
    const cardBuy = stored({ id: 'k', kind: 'expense', cardId: 'card-c', amountCents: 500 })
    expect(existingForSource([cardBuy], A, new Map())).toEqual([])
    expect(existingForSource([cardBuy], C, new Map())[0]?.signedCents).toBe(-500)
  })
})

describe('categoria sugerida na revisão', () => {
  const cats = [
    { id: 'ali', name: 'Alimentação', kind: 'expense' as const, parent_id: null, icon: 'utensils', color: 'orange', archived: false, sort_order: 20 },
    { id: 'deliv', name: 'Delivery', kind: 'expense' as const, parent_id: 'ali', icon: 'utensils', color: 'orange', archived: false, sort_order: 100 },
    { id: 'minha', name: 'Pedidos', kind: 'expense' as const, parent_id: 'ali', icon: 'utensils', color: 'orange', archived: false, sort_order: 100 },
  ]
  const base = {
    fingerprints: ['f1'], statuses: [{ kind: 'new' as const }], source: { type: 'card' as const, id: 'c1' }, history: [], cardsPaidFromSource: [],
    rows: [{ line: 1, date: '2026-12-01', signedCents: -4590, description: 'IFOOD *PIZZA', externalId: null, original: 'IFOOD *PIZZA' } as ParsedRow],
  }
  it('palavra comum sugere a subcategoria', () => {
    expect(buildReviewRows({ ...base, rules: [], categories: cats })[0]?.categoryId).toBe('deliv')
  })
  it('Pix recebido com categoria de gasto (regra ou histórico) entra como Reembolso', () => {
    const pix = { ...base, source: { type: 'account' as const, id: 'a1' },
      rows: [{ line: 1, date: '2026-12-01', signedCents: 3000, description: 'PIX TRANSF FULANO', externalId: null, original: 'PIX TRANSF FULANO' } as ParsedRow] }
    const r = buildReviewRows({ ...pix, rules: [{ pattern: 'pix transf fulano', categoryId: 'ali', scope: null }], categories: cats })[0]
    expect(r?.kind).toBe('refund')
    expect(r?.categoryId).toBe('ali')
    // Sem categoria de gasto continua entrada
    expect(buildReviewRows({ ...pix, rules: [], categories: cats })[0]?.kind).toBe('income')
  })
  it('regra da pessoa vence a sugestão automática', () => {
    expect(buildReviewRows({ ...base, rules: [{ pattern: 'ifood', categoryId: 'minha', scope: null }], categories: cats })[0]?.categoryId).toBe('minha')
  })
})

describe('faturas e extrato do Itaú na revisão', () => {
  const card: Source = { type: 'card', id: 'card-c' }
  const row = (p: Partial<ParsedRow>): ParsedRow => ({ line: 1, date: '2026-12-07', signedCents: -100, description: 'X', externalId: null, original: '', ...p })

  async function reviewCard(rows: ParsedRow[], existing: StoredTx[] = [], batches = new Map<string, string>(), payFrom: string | null = 'acc-a') {
    const fps = await fingerprints(rows, sourceKey(card))
    const statuses = classifyRows(rows, fps, existingForSource(existing, card, batches), rows.map((r) => r.installment ?? detectInstallment(r.description)))
    return buildReviewRows({ rows, fingerprints: fps, statuses, source: card, rules: [], history: [], cardsPaidFromSource: [], cardPaymentAccountId: payFrom })
  }

  it('pagamento lido na fatura vira pagamento de fatura da conta que paga o cartão, com o vencimento', async () => {
    const r = await reviewCard([row({ signedCents: 612345, description: 'Pagamento Debito Automatico', invoiceDue: '2026-12-07' })])
    expect(r[0]).toMatchObject({ kind: 'card_payment', include: true, counterpartId: 'acc-a' })
    expect(buildPlan(r, card).inserts[0]).toMatchObject({ kind: 'card_payment', account_id: 'acc-a', card_id: 'card-c', amount_cents: 612345, invoice_due: '2026-12-07' })
  })
  it('sem conta de pagamento no cartão, o pagamento fica de fora', async () => {
    const r = await reviewCard([row({ signedCents: 612345, description: 'PAGAMENTO DEB AUTOMATIC' })], [], new Map(), null)
    expect(r[0]).toMatchObject({ kind: 'ignore', include: false })
  })
  it('compra guarda o vencimento e a parcela informada pelo arquivo', async () => {
    const r = await reviewCard([row({ signedCents: -8820, description: 'Loja Exemplo', installment: { number: 5, total: 12 }, invoiceDue: '2027-01-06' })])
    expect(buildPlan(r, card).inserts[0]).toMatchObject({ kind: 'expense', installment_number: 5, installment_total: 12, invoice_due: '2027-01-06' })
  })
  it('Excel aberto e depois o PDF fechado do mesmo mês: nada duplica; duas compras iguais continuam duas', async () => {
    const fromXlsx = [
      stored({ id: 'x1', cardId: 'card-c', date: '2026-12-12', amountCents: 17345, description: 'Posto Exemplo Comercial Centrobra', fingerprint: 'a'.repeat(64), importBatchId: 'lx' }),
      stored({ id: 'x2', cardId: 'card-c', date: '2026-12-15', amountCents: 1000, description: 'Uber Trip', fingerprint: 'b'.repeat(64), importBatchId: 'lx' }),
    ]
    const pdf = [
      row({ date: '2026-12-12', signedCents: -17345, description: 'POSTO EXEMPLO COMERCIAL CE' }),
      row({ date: '2026-12-15', signedCents: -1000, description: 'UBER UBER *TRIP HELP.US' }),
      row({ date: '2026-12-15', signedCents: -1000, description: 'UBER UBER *TRIP HELP.US' }),
    ]
    const r = await reviewCard(pdf, fromXlsx, new Map([['lx', 'card:card-c']]))
    expect(r.map((x) => x.status.kind === 'duplicate' ? x.status.reason : x.status.kind)).toEqual(['other_file', 'other_file', 'new'])
  })
  it('extrato da conta depois da fatura: o débito da fatura já veio pela fatura', async () => {
    const paid = stored({ id: 'p1', kind: 'card_payment', accountId: 'acc-a', cardId: 'card-c', date: '2026-12-07', amountCents: 612345, description: 'Pagamento Debito Automatico', fingerprint: 'c'.repeat(64), importBatchId: 'lx' })
    const r = await review([row({ signedCents: -612345, description: 'FATURA CARTAO MASTER' })], A, [paid], new Map([['lx', 'card:card-c']]))
    expect(r[0]?.status).toMatchObject({ kind: 'duplicate', reason: 'other_side' })
  })
  it('conta que paga 2 cartões: escolhe o cartão pela fatura em aberto de mesmo valor', async () => {
    const rows = [row({ signedCents: -398760, description: 'FATURA CARTAO VISA' })]
    const fps = await fingerprints(rows, sourceKey(A))
    const r = buildReviewRows({ rows, fingerprints: fps, statuses: classifyRows(rows, fps, []), source: A, rules: [], history: [],
      cardsPaidFromSource: ['mc', 'visa'], openInvoices: [{ cardId: 'mc', amountCents: 612345 }, { cardId: 'visa', amountCents: 398760 }] })
    expect(r[0]).toMatchObject({ kind: 'card_payment', counterpartId: 'visa' })
  })
})
