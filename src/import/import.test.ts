import { describe, expect, it } from 'vitest'
import { parseAmount, parseDate } from './amounts'
import { decodeText } from './decode'
import { parseOfx } from './ofx'
import { applyCsvTemplate, detectDelimiter, parseCsv, type CsvTemplate } from './csv'
import { detectInstallment, stripInstallment } from './installments'
import { classifyRows, fingerprints, type ExistingTx } from './dedupe'
import { applyRules, guessKind } from './classify'
import { CSV_SEMICOLON, CSV_SPLIT, OFX_CORRUPTED, OFX_SGML_BANK, OFX_XML_CARD } from './fixtures'

describe('valores e datas', () => {
  it.each([
    ['-45.90', -4590], ['5000.00', 500000], ['-32,50', -3250], ['1.234,56', 123456], ['1,234.56', 123456],
    ['-1.234,56', -123456], ['(12,30)', -1230], ['R$ 10', 1000], ['12,3', 1230], ['1.234', 123400],
    ['1.234.567', 123456700], ['12.3400', 1234], ['10-', -1000], ['+5', 500], ['0,29', 29],
  ])('%s -> %i', (t, c) => expect(parseAmount(t)).toBe(c))
  it.each(['', 'abc', '1.2.34', '12.345', '1,23,45', '12.3456'])('recusa "%s"', (t) => {
    // "12.345" é milhar (12345,00)? Ambíguo com 3 casas: tratamos como milhar.
    if (t === '12.345') return expect(parseAmount(t)).toBe(1234500)
    expect(parseAmount(t)).toBeNull()
  })
  it('datas', () => {
    expect(parseDate('20260302120000[-3:BRT]', 'ymd')).toBe('2026-03-02')
    expect(parseDate('31/01/2026')).toBe('2026-01-31')
    expect(parseDate('31/02/2026')).toBeNull()
    expect(parseDate('2026-3-5')).toBe('2026-03-05')
    expect(parseDate('05/03/26')).toBe('2026-03-05')
  })
})

describe('codificação', () => {
  it('lê Windows-1252 com acentos', () => {
    const bytes = new Uint8Array([0x43, 0x41, 0x46, 0xc9, 0x20, 0x53, 0xc3, 0x4f]) // "CAFÉ SÃO" em 1252
    expect(decodeText(bytes)).toEqual({ text: 'CAFÉ SÃO', encoding: 'windows-1252' })
  })
  it('lê UTF-8 (com e sem BOM)', () => {
    const utf8 = new TextEncoder().encode('Café São João')
    expect(decodeText(utf8).text).toBe('Café São João')
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8])).text).toBe('Café São João')
  })
  it('respeita CHARSET:1252 do cabeçalho OFX', () => {
    const head = new TextEncoder().encode('OFXHEADER:100\nCHARSET:1252\n<OFX>')
    const bytes = new Uint8Array([...head, 0xc7, 0xc3]) // "ÇÃ"
    expect(decodeText(bytes).text.endsWith('ÇÃ')).toBe(true)
  })
})

describe('OFX', () => {
  it('SGML sem fechamento de tags (conta corrente)', () => {
    const r = parseOfx(OFX_SGML_BANK)
    expect(r.statementType).toBe('bank')
    expect(r.bank).toBe('Itaú')
    expect(r.rows).toHaveLength(5)
    expect(r.rows[0]).toMatchObject({ date: '2026-03-02', signedCents: -4590, externalId: 'A001', description: 'PADARIA EXEMPLO' })
    expect(r.ledgerBalance).toEqual({ cents: 358474, date: '2026-03-31' })
    expect(r.unreadable).toEqual([])
  })
  it('XML de cartão com vírgula decimal e acentos', () => {
    const r = parseOfx(OFX_XML_CARD)
    expect(r.statementType).toBe('card')
    expect(r.rows.map((x) => x.signedCents)).toEqual([-3250, -3250, 50000, 1200])
    expect(r.rows[0]?.description).toBe('Café da Esquina')
  })
  it('arquivo corrompido: mostra o que não leu, não descarta em silêncio', () => {
    const r = parseOfx(OFX_CORRUPTED)
    expect(r.rows).toHaveLength(1)
    expect(r.unreadable.map((u) => u.reason)).toEqual(['Data ausente ou inválida', 'Valor ausente ou inválido'])
  })
  it('não é OFX', () => {
    expect(parseOfx('qualquer coisa').warnings[0]).toMatch(/não parece/)
  })
})

describe('CSV', () => {
  const t: CsvTemplate = {
    name: 'teste', delimiter: ';', skipRows: 1, dateColumn: 0, dateFormat: 'dmy', descriptionColumns: [1],
    amountMode: 'single', amountColumn: 2, debitColumn: 0, creditColumn: 0, invert: false,
  }
  it('detecta ponto e vírgula e respeita aspas', () => {
    expect(detectDelimiter(CSV_SEMICOLON)).toBe(';')
    expect(parseCsv(CSV_SEMICOLON)[1]).toEqual(['02/03/2026', 'Mercado Bom; Preço', '-120,35'])
  })
  it('aplica o modelo e separa as linhas ilegíveis', () => {
    const r = applyCsvTemplate(CSV_SEMICOLON, t)
    expect(r.rows.map((x) => [x.date, x.signedCents, x.description])).toEqual([
      ['2026-03-02', -12035, 'Mercado Bom; Preço'],
      ['2026-03-02', -3500, 'Farmácia Saúde'],
      ['2026-03-05', 150000, 'Transferência recebida'],
    ])
    expect(r.unreadable).toHaveLength(1)
    expect(r.unreadable[0]?.line).toBe(5)
  })
  it('colunas de débito e crédito', () => {
    const r = applyCsvTemplate(CSV_SPLIT, { ...t, delimiter: ',', dateFormat: 'ymd', amountMode: 'split', debitColumn: 2, creditColumn: 3 })
    expect(r.rows.map((x) => x.signedCents)).toEqual([-15020, 4000])
  })
  it('inverter sinal (fatura em que a compra vem positiva)', () => {
    const r = applyCsvTemplate('d,t,v\n2026-03-01,Compra,"10,00"', { ...t, delimiter: ',', dateFormat: 'ymd', invert: true })
    expect(r.rows[0]?.signedCents).toBe(-1000)
  })
})

describe('parcelas no texto', () => {
  it.each([
    ['LOJA X PARC 03/10', { number: 3, total: 10 }],
    ['Loja X 3/10', { number: 3, total: 10 }],
    ['LOJA Y PARCELA 2 DE 6', { number: 2, total: 6 }],
    ['COMPRA 05 DE 12', { number: 5, total: 12 }],
  ])('%s', (d, e) => expect(detectInstallment(d)).toEqual(e))
  it.each(['PADARIA', 'PIX 24/7', 'DATA 03/10/2026', '11/10'])('não confunde "%s"', (d) => {
    expect(detectInstallment(d)).toBeNull()
  })
  it('remove a parcela da descrição', () => expect(stripInstallment('LOJA X PARC 03/10')).toBe('LOJA X'))
})

describe('duplicidade (critério de pronto da Fase 3)', () => {
  const rows = parseOfx(OFX_SGML_BANK).rows

  it('reimportar o MESMO arquivo gera zero novos', async () => {
    const fps = await fingerprints(rows, 'account:a')
    const existing: ExistingTx[] = rows.map((r, i) => ({
      id: `t${i}`, date: r.date, amountCents: Math.abs(r.signedCents), signedCents: r.signedCents,
      description: r.description, fingerprint: fps[i] ?? null, externalId: r.externalId, importBatchId: 'b1',
    }))
    const status = classifyRows(rows, await fingerprints(rows, 'account:a'), existing)
    expect(status.filter((s) => s.kind === 'new')).toHaveLength(0)
  })

  it('banco que muda o FITID a cada download: ainda assim zero duplicados', async () => {
    const fps = await fingerprints(rows, 'account:a')
    const existing: ExistingTx[] = rows.map((r, i) => ({
      id: `t${i}`, date: r.date, amountCents: 0, signedCents: r.signedCents, description: r.description,
      fingerprint: fps[i] ?? null, externalId: null, importBatchId: 'b1',
    }))
    const changed = rows.map((r) => ({ ...r, externalId: `novo-${r.externalId ?? ''}` }))
    const status = classifyRows(changed, await fingerprints(changed, 'account:a'), existing)
    expect(status.every((s) => s.kind === 'duplicate')).toBe(true)
  })

  it('período sobreposto: só as linhas novas entram', async () => {
    const first = rows.slice(0, 3)
    const fps1 = await fingerprints(first, 'account:a')
    const existing: ExistingTx[] = first.map((r, i) => ({
      id: `t${i}`, date: r.date, amountCents: 0, signedCents: r.signedCents, description: r.description,
      fingerprint: fps1[i] ?? null, externalId: r.externalId, importBatchId: 'b1',
    }))
    const status = classifyRows(rows, await fingerprints(rows, 'account:a'), existing)
    expect(status.map((s) => s.kind)).toEqual(['duplicate', 'duplicate', 'duplicate', 'new', 'new'])
  })

  it('duas compras idênticas no mesmo dia continuam sendo duas', async () => {
    const card = parseOfx(OFX_XML_CARD).rows
    const fps = await fingerprints(card, 'card:c')
    expect(fps[0]).not.toBe(fps[1])
    const status = classifyRows(card, fps, [])
    expect(status.filter((s) => s.kind === 'new')).toHaveLength(4)
    // E sem FITID também (CSV):
    const noId = card.map((r) => ({ ...r, externalId: null }))
    const fps2 = await fingerprints(noId, 'card:c')
    expect(new Set(fps2).size).toBe(4)
  })

  it('a mesma compra em origens diferentes não é duplicada', async () => {
    const [a] = await fingerprints(rows.slice(0, 1), 'account:a')
    const [b] = await fingerprints(rows.slice(0, 1), 'account:b')
    expect(a).not.toBe(b)
  })

  it('concilia com lançamento manual (mesmo valor, até 3 dias), usando cada um uma vez', async () => {
    const manual: ExistingTx[] = [
      { id: 'm1', date: '2026-03-01', amountCents: 4590, signedCents: -4590, description: 'Padaria', fingerprint: null, externalId: null, importBatchId: null },
    ]
    const status = classifyRows(rows, await fingerprints(rows, 'account:a'), manual)
    expect(status[0]).toMatchObject({ kind: 'match', txId: 'm1', description: 'Padaria', date: '2026-03-01' })
    expect(status[1]).toEqual({ kind: 'new' }) // a segunda padaria não reaproveita o mesmo manual
  })
})

describe('tipo sugerido', () => {
  const row = (description: string, signedCents: number) => ({ line: 1, date: '2026-03-01', signedCents, description, externalId: null, original: description })
  it('conta corrente', () => {
    expect(guessKind(row('PADARIA', -100), 'account')).toBe('expense')
    expect(guessKind(row('SALARIO', 100), 'account')).toBe('income')
    expect(guessKind(row('PAGAMENTO FATURA CARTAO', -100), 'account')).toBe('card_payment')
    expect(guessKind(row('TRANSF ENTRE CONTAS', -100), 'account')).toBe('transfer')
    expect(guessKind(row('ESTORNO COMPRA', 100), 'account')).toBe('refund')
  })
  it('investimento é gasto (cuidado em outro app); resgate é entrada', () => {
    expect(guessKind(row('APLICACAO CDB', -100), 'account')).toBe('expense')
    expect(guessKind(row('INVEST FACIL', -100), 'account')).toBe('expense')
    expect(guessKind(row('RESGATE POUPANCA', 100), 'account')).toBe('income')
    expect(guessKind(row('REND PAGO APLIC AUT MAIS', 100), 'account')).toBe('income')
  })
  it('cartão: pagamento recebido é ignorado (já conta pela conta)', () => {
    expect(guessKind(row('Pagamento recebido', 50000), 'card')).toBe('ignore')
    expect(guessKind(row('Café', -100), 'card')).toBe('expense')
    expect(guessKind(row('Estorno Café', 100), 'card')).toBe('refund')
  })
  it('regras "fazer sempre assim"', () => {
    const rules = [{ pattern: 'padaria exemplo', categoryId: 'pad', scope: 'household' as const }]
    expect(applyRules('PADARIA EXEMPLO 123', rules)?.categoryId).toBe('pad')
    expect(applyRules('OUTRA LOJA', rules)).toBeNull()
  })
})

describe('parcela lançada à mão x parcela importada', () => {
  it('casa a parcela 3/10 mesmo com datas distantes, sem duplicar', async () => {
    const rows = parseOfx(OFX_SGML_BANK).rows
    const manual: ExistingTx[] = [{
      id: 'p3', date: '2026-03-25', amountCents: 8990, signedCents: -8990, description: 'Loja X', fingerprint: null,
      externalId: null, importBatchId: null, installmentNumber: 3, installmentTotal: 10,
    }]
    const inst = rows.map((r) => detectInstallment(r.description))
    const status = classifyRows(rows, await fingerprints(rows, 'account:a'), manual, inst)
    expect(status[4]).toMatchObject({ kind: 'match', txId: 'p3' })
  })
})
