import { describe, expect, it } from 'vitest'
import { buildSavings, findRecurring, measure, realized, type SpendItem } from './savings'

let n = 0
const it_ = (date: string, cents: number, description: string, categoryId: string | null = 'outros', extra: Partial<SpendItem> = {}): SpendItem =>
  ({ id: `t${++n}`, date, cents, description, categoryId, installment: false, outsideAverage: false, ...extra })
const cats: Record<string, string> = { outros: 'Outros', assin: 'Assinaturas', merc: 'Alimentação › Mercado', rest: 'Alimentação › Restaurantes', tar: 'Financeiro › Juros e multas', mor: 'Moradia › Aluguel ou financiamento', casa: 'Moradia', inv: 'Investimentos', comb: 'Transporte › Combustível' }
const name = (id: string | null) => (id ? cats[id] ?? '—' : 'Sem categoria')
const months = (...ms: string[]) => new Set(ms)
const ALL = months('2026-01', '2026-02', '2026-03', '2026-04', '2026-05')
const today = '2026-06-10'
const run = (items: SpendItem[], extra = {}) => buildSavings({ items, today, dataMonths: ALL, categoryName: name, ...extra })

describe('recorrências', () => {
  it('assinatura mensal vira sugestão com custo anual; compra frequente não', () => {
    const items = [
      ...['01', '02', '03', '04', '05'].map((m) => it_(`2026-${m}-05`, 3990, 'NETFLIX.COM', 'assin')),
      ...['02', '03', '04', '05'].flatMap((m) => [it_(`2026-${m}-03`, 1200, 'PADARIA SOL', 'merc'), it_(`2026-${m}-20`, 1300, 'PADARIA SOL', 'merc')]),
    ]
    const r = run(items)
    const s = r.find((x) => x.rule === 1)
    expect(s).toMatchObject({ key: 'recorrente:netflix com', monthly: 3990, yearly: 47880 })
    expect(s?.math).toContain('R$ 39,90 × 12 meses = R$ 478,80')
    expect(s?.evidence).toHaveLength(5)
    expect(r.some((x) => x.title.includes('PADARIA'))).toBe(false)
  })
  it('aumento de preço', () => {
    const items = ['01', '02', '03', '04'].map((m) => it_(`2026-${m}-10`, 2190, 'SPOTIFY', 'assin'))
    items.push(it_('2026-05-10', 2390, 'SPOTIFY', 'assin'))
    const s = run(items).find((x) => x.rule === 2)
    expect(s).toMatchObject({ monthly: 200, yearly: 2400 })
    expect(s?.found).toContain('R$ 21,90 para R$ 23,90 (+9%)')
  })
  it('com menos de 3 meses completos não acusa recorrência; aluguel (Moradia) não vira "cancele"', () => {
    expect(findRecurring([it_('2026-04-05', 100, 'X'), it_('2026-05-05', 100, 'X')], today, months('2026-04', '2026-05'))).toEqual([])
    const rent = ['01', '02', '03', '04', '05'].map((m) => it_(`2026-${m}-05`, 200000, 'ALUGUEL APTO', 'mor'))
    expect(run(rent).filter((s) => s.rule === 1)).toEqual([])
  })
})

describe('outras regras', () => {
  it('cobrança em dobro: mesmo lugar e valor em até 2 dias; sem valor mensal', () => {
    const s = run([it_('2026-06-01', 15990, 'LOJA ABC'), it_('2026-06-02', 15990, 'LOJA ABC'), it_('2026-05-20', 15990, 'LOJA ABC')])
      .find((x) => x.rule === 3)
    expect(s).toMatchObject({ monthly: null, yearly: null, impact: 15990 })
    expect(s?.found).toContain('em 1 dia')
    // Ônibus todo dia, mesmo valor: hábito, não erro
    const bus = Array.from({ length: 10 }, (_, i) => it_(`2026-06-0${(i % 9) + 1}`, 500, 'METRO'))
    expect(run(bus).some((x) => x.rule === 3)).toBe(false)
  })
  it('vários streamings ao mesmo tempo: economia = o mais barato', () => {
    const items = ['02', '03', '04', '05'].flatMap((m) => [
      it_(`2026-${m}-05`, 5590, 'NETFLIX', 'assin'), it_(`2026-${m}-08`, 3390, 'DISNEY PLUS', 'assin'), it_(`2026-${m}-09`, 2990, 'GLOBOPLAY', 'assin'),
    ])
    const s = run(items).find((x) => x.rule === 4)
    expect(s?.title).toBe('3 serviços de streaming de vídeo ao mesmo tempo')
    expect(s).toMatchObject({ monthly: 2990, yearly: 35880 })
  })
  it('tarifas: média dos últimos 3 meses completos', () => {
    const items = [it_('2026-03-02', 3500, 'TARIFA PACOTE SERVICOS'), it_('2026-04-02', 3500, 'TARIFA PACOTE SERVICOS'), it_('2026-05-02', 3500, 'TARIFA PACOTE SERVICOS'),
      it_('2026-05-15', 1210, 'IOF COMPRA EXTERIOR'), it_('2026-05-15', 990, 'ENCARGOS', 'tar')]
    const s = run(items).find((x) => x.rule === 5)
    // (3 × 35,00 + 12,10 + 9,90) ÷ 3 = 42,33
    expect(s).toMatchObject({ monthly: 4233, yearly: 50796 })
  })
  it('categoria acima da média (só meses com dados) e simulação de voltar à média', () => {
    const items = [it_('2026-02-10', 60000, 'MERCADO A', 'merc'), it_('2026-03-10', 60000, 'MERCADO A', 'merc'), it_('2026-05-10', 90000, 'MERCADO A', 'merc')]
    const dm = months('2026-02', '2026-03', '2026-05') // abril sem dados: fica fora
    const s = buildSavings({ items, today, dataMonths: dm, categoryName: name }).find((x) => x.rule === 6)
    expect(s).toMatchObject({ monthly: 30000, yearly: 360000, key: 'categoria:merc:2026-05' })
    expect(s?.found).toContain('média de R$ 600,00 (2 meses antes). +50%')
  })
  it('gasto "fora da média" não dispara categoria acima da média', () => {
    const items = [it_('2026-03-10', 10000, 'X', 'rest'), it_('2026-04-10', 10000, 'X', 'rest'), it_('2026-05-10', 50000, 'VIAGEM', 'rest', { outsideAverage: true })]
    expect(run(items).some((x) => x.rule === 6)).toBe(false)
  })
  it('muitos gastos pequenos', () => {
    const items = Array.from({ length: 10 }, (_, i) => it_(`2026-05-${String(i + 1).padStart(2, '0')}`, 1800, `CAFE ${'ABCDEFGHIJ'[i]}`, 'rest'))
    const s = run(items).find((x) => x.rule === 7)
    expect(s).toMatchObject({ monthly: 9000, yearly: 108000 })
  })
  it('conta de luz fora do padrão', () => {
    const items = [it_('2026-01-12', 18000, 'ENEL SP'), it_('2026-02-12', 19000, 'ENEL SP'), it_('2026-03-12', 18500, 'ENEL SP'), it_('2026-04-12', 18000, 'ENEL SP'), it_('2026-05-12', 24000, 'ENEL SP')]
    const r = run(items)
    expect(r.find((x) => x.rule === 8)).toMatchObject({ monthly: 5500 }) // 240 − mediana(190, 185, 180)
    expect(r.some((x) => x.rule === 1)).toBe(false) // conta de consumo não é "assinatura"
  })
  it('parcelas pesando na renda (≥ 30%), sem valor de economia', () => {
    const income = new Map([['2026-03', 500000], ['2026-04', 500000], ['2026-05', 500000]])
    expect(run([], { incomeByMonth: income, installmentsNextMonth: 160000 }).find((x) => x.rule === 9)).toMatchObject({ monthly: null })
    expect(run([], { incomeByMonth: income, installmentsNextMonth: 100000 }).some((x) => x.rule === 9)).toBe(false)
  })
  it('ordena por impacto anual', () => {
    const items = [
      ...['01', '02', '03', '04', '05'].map((m) => it_(`2026-${m}-05`, 1990, 'APP X', 'assin')),
      ...['01', '02', '03', '04', '05'].map((m) => it_(`2026-${m}-06`, 9990, 'ACADEMIA FIT', 'outros')),
    ]
    expect(run(items).map((s) => s.monthly)).toEqual([9990, 1990])
  })
})

describe('economia realizada', () => {
  it('soma o que ficou abaixo da referência em cada mês completo depois da decisão', () => {
    const items = [it_('2026-03-05', 3990, 'NETFLIX'), it_('2026-04-05', 3990, 'NETFLIX'), it_('2026-05-05', 2000, 'NETFLIX')]
    const t = { type: 'merchant', key: 'netflix' } as const
    expect(measure(items, t, '2026-04', name)).toBe(3990)
    // Decidiu em março: abril não caiu (0), maio caiu 19,90
    expect(realized(items, t, 3990, '2026-03-20', today, ALL, name)).toEqual({ months: 2, saved: 1990, lastMonth: 2000 })
    // Decidiu agora: nenhum mês completo depois
    expect(realized(items, t, 3990, today, today, ALL, name).months).toBe(0)
  })
})

describe('regras pelo grupo da categoria', () => {
  it('gasto no grupo Financeiro conta como tarifa mesmo sem palavra de tarifa na descrição', () => {
    const items = [it_('2026-04-05', 3000, 'BANCO XYZ PACOTE', 'tar'), it_('2026-05-05', 3000, 'COBRANCA MENSAL', 'tar')]
    expect(measure(items, { type: 'fees' }, '2026-05', name)).toBe(3000)
  })
})

describe('investimentos', () => {
  it('combustível e mercado com valor fixo não viram "cobrança recorrente: cancele"', () => {
    const items = ['01', '02', '03', '04', '05'].flatMap((m) => [it_(`2026-${m}-15`, 18000, 'POSTO EXEMPLO', 'comb'), it_(`2026-${m}-12`, 65000, 'SUPERMERCADO EXEMPLO', 'merc')])
    expect(run(items).filter((s) => s.rule === 1)).toEqual([])
  })
  it('dinheiro investido nunca vira sugestão de economia', () => {
    const items = ['01', '02', '03', '04', '05'].map((m) => it_(`2026-${m}-05`, m === '05' ? 300000 : 100000, 'PIX INVESTIMENTO', 'inv'))
    expect(run(items)).toEqual([])
  })
})
