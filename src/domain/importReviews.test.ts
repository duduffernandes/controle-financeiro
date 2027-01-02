import { describe, expect, it } from 'vitest'
import { DEFAULT_IMPORT_SETTINGS } from './importSettings'
import { lateRefunds, manualTwins, valueDuplicates, type ReviewTx } from './importReviews'

const tx = (p: Partial<ReviewTx> & { id: string }): ReviewTx => ({
  ownerId: 'u', kind: 'expense', scope: 'personal', date: '2026-11-10', amountCents: 3990, accountId: null, cardId: 'c1',
  transferAccountId: null, direction: null, categoryId: 'cat', description: 'STREAMING EXEMPLO', installmentNumber: null,
  installmentTotal: null, outsideAverage: false, fingerprint: `fp-${p.id}`, externalId: null, importBatchId: 'b1',
  originalDescription: null, ...p,
})
const batches = new Map([['b1', '2026-11-20T10:00:00Z'], ['b2', '2026-12-20T10:00:00Z']])

describe('Valores que mudaram', () => {
  it('mesmo dia e loja em lotes diferentes com poucos centavos de diferença: mantém o mais novo', () => {
    const f = valueDuplicates([tx({ id: 'velho', amountCents: 3990 }), tx({ id: 'novo', amountCents: 3950, importBatchId: 'b2' })], DEFAULT_IMPORT_SETTINGS, '2026-01-01', batches)
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ kind: 'valor', keepId: 'novo', otherId: 'velho', key: 'rev-valor:velho|novo' })
  })
  it('do mesmo lote (duas compras) ou fora da tolerância: nada', () => {
    expect(valueDuplicates([tx({ id: 'a' }), tx({ id: 'b', amountCents: 3950 })], DEFAULT_IMPORT_SETTINGS, '2026-01-01', batches)).toEqual([])
    expect(valueDuplicates([tx({ id: 'a' }), tx({ id: 'b', amountCents: 9990, importBatchId: 'b2' })], DEFAULT_IMPORT_SETTINGS, '2026-01-01', batches)).toEqual([])
  })
})

describe('Estornos que demoraram', () => {
  const compra = tx({ id: 'compra', date: '2026-06-01', amountCents: 12990, description: 'LOJA EXEMPLO', categoryId: 'roupas', scope: 'household' })
  const credito = tx({ id: 'cred', kind: 'income', date: '2026-10-29', amountCents: 12990, description: 'LOJA EXEMPLO ESTORNO', categoryId: null, importBatchId: 'b2' })
  it('crédito igual à compra dentro do prazo escolhido', () => {
    const f = lateRefunds([compra, credito], 180, '2026-01-01')
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ kind: 'estorno', keepId: 'cred', otherId: 'compra', patch: { kind: 'refund', category_id: 'roupas', scope: 'household' } })
  })
  it('fora do prazo: nada', () => {
    expect(lateRefunds([compra, credito], 90, '2026-01-01')).toEqual([])
  })
})

describe('Lançados à mão repetidos', () => {
  const mao = tx({ id: 'mao', date: '2026-11-01', description: 'Streaming', fingerprint: null, importBatchId: null, categoryId: 'assin' })
  const imp = tx({ id: 'imp', date: '2026-12-11', originalDescription: null, categoryId: null, importBatchId: 'b2', fingerprint: 'fp-imp', externalId: 'x1' })
  it('manual + importado iguais a 40 dias com 2 meses: liga no manual e apaga o importado', () => {
    const f = manualTwins([mao, imp], 2, '2026-12-20')
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ kind: 'mao', keepId: 'mao', otherId: 'imp', key: 'rev-mao:mao|imp' })
    expect(f[0]?.patch).toMatchObject({ date: '2026-12-11', fingerprint: 'fp-imp', external_id: 'x1', original_description: 'STREAMING EXEMPLO', category_id: 'assin' })
    expect(f[0]?.patch).not.toHaveProperty('description')
  })
  it('com 1 mês a diferença de 40 dias não entra', () => {
    expect(manualTwins([mao, imp], 1, '2026-12-20')).toEqual([])
  })
})
