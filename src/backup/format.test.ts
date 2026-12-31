import { describe, expect, it } from 'vitest'
import { buildBackup, csvCell, csvMoney, parseBackup, planRestore, transactionsCsv, type BackupData } from './format'

const ME = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const empty = (): BackupData => buildBackup(ME, {}, new Date(0)).data

describe('cópia dos dados', () => {
  it('leva só as colunas conhecidas e volta igual', () => {
    const b = buildBackup(ME, { accounts: [{ id: 'a1', owner_id: ME, nickname: 'Corrente', household_id: 'h', created_at: 'x', senha: '123' }] }, new Date('2026-12-22T10:00:00Z'))
    expect(b.data.accounts).toEqual([{ id: 'a1', owner_id: ME, nickname: 'Corrente' }])
    const back = parseBackup(JSON.stringify(b))
    expect(back.ok && back.backup.data.accounts).toEqual(b.data.accounts)
  })
  it('recusa arquivo errado com mensagem clara', () => {
    expect(parseBackup('{oi')).toEqual({ ok: false, error: 'O arquivo não é um JSON válido.' })
    expect(parseBackup('{"app":"outro"}')).toMatchObject({ ok: false, error: 'Este arquivo não é uma cópia deste app.' })
    expect(parseBackup(JSON.stringify({ app: 'controle-financeiro-fw', version: 1 }))).toMatchObject({ ok: false, error: 'O arquivo está incompleto ou foi alterado.' })
  })
})

describe('restauração', () => {
  const backup = () => buildBackup(ME, {
    categories: [{ id: 'c-old', name: 'Mercado', kind: 'expense' }, { id: 'c-pet', name: 'Pets do sítio', kind: 'expense' }],
    accounts: [{ id: 'a1', owner_id: ME }, { id: 'a2', owner_id: OTHER }],
    transactions: [
      { id: 't1', owner_id: ME, category_id: 'c-old', fingerprint: 'f1' },
      { id: 't2', owner_id: ME, category_id: 'c-pet', fingerprint: 'f2' },
      { id: 't3', owner_id: ME, fingerprint: 'f3' },
    ],
    budgets: [{ id: 'b1', scope: 'household', owner_id: null, category_id: 'c-old' }],
    bill_payments: [{ id: 'p1', bill_id: 'sem-conta', due_date: '2026-01-01', created_by: ME }],
  }, new Date(0))

  it('só acrescenta o que falta, troca categorias pelo nome e cria as que não existem', () => {
    const current = empty()
    current.categories = [{ id: 'c-new', name: 'mercado', kind: 'expense' }]
    current.transactions = [{ id: 'outro-id', owner_id: ME, fingerprint: 'f3' }] // mesmo lançamento já importado
    const plan = planRestore(backup(), current, ME)
    expect(plan.newCategories.map((c) => c.name)).toEqual(['Pets do sítio'])
    expect(plan.insert.transactions.map((t) => [t.id, t.category_id])).toEqual([['t1', 'c-new'], ['t2', 'c-pet']])
    expect(plan.insert.budgets[0]?.category_id).toBe('c-new')
    expect(plan.insert.accounts.map((a) => a.id)).toEqual(['a1']) // a2 é de outra pessoa
    expect(plan.notYours).toBe(1)
    // f3 já existe; pagamento de conta que não existe é pulado
    expect(plan.skipped).toBe(2)
  })
  it('restaurar duas vezes não duplica nada', () => {
    const b = backup()
    const current = empty()
    current.categories = b.data.categories
    for (const t of ['accounts', 'transactions', 'budgets'] as const) current[t] = b.data[t]
    const plan = planRestore(b, current, ME)
    expect(Object.values(plan.insert).flat()).toEqual([])
    expect(plan.newCategories).toEqual([])
  })
  it('cópia de outra pessoa não entra', () => {
    const plan = planRestore(backup(), empty(), OTHER)
    expect(Object.values(plan.insert).flat()).toEqual([])
    expect(plan.notYours).toBeGreaterThan(0)
  })
})

describe('CSV', () => {
  it('protege contra fórmulas e escapa aspas e ponto e vírgula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('Padaria; centro')).toBe('"Padaria; centro"')
    expect(csvCell('-R$ 10')).toBe(`'-R$ 10`)
    expect(csvMoney(-123456)).toBe('-1234,56')
    expect(csvMoney(5)).toBe('0,05')
  })
  it('lançamentos com sinal, tipo, Casa e acentos', () => {
    const csv = transactionsCsv([
      { date: '2026-12-02', description: 'Salário', amount_cents: 500000, kind: 'income', scope: 'personal' },
      { date: '2026-12-01', description: 'Açougue', amount_cents: 4590, kind: 'expense', scope: 'household', category_id: 'c', installment_number: 2, installment_total: 3 },
    ], { category: (id) => (id ? 'Mercado' : ''), source: () => 'Corrente' })
    const lines = csv.split('\r\n')
    expect(lines[0]?.startsWith('\uFEFFData;Descrição;Valor')).toBe(true)
    expect(lines[1]).toBe('01/12/2026;Açougue;-45,90;Gasto;Casa;Mercado;Corrente;2/3;;')
    expect(lines[2]).toBe('02/12/2026;Salário;5000,00;Receita;Pessoal;;Corrente;;;')
  })
})

describe('restauração de categorias em grupos', () => {
  it('acha a subcategoria pelo nome dentro do grupo e cria grupo antes da filha', () => {
    const b = buildBackup(ME, {
      categories: [
        { id: 'b-sub', name: 'Feira', kind: 'expense', parent_id: 'b-ali', icon: 'utensils', color: 'orange' },
        { id: 'b-ali', name: 'Alimentação', kind: 'expense', parent_id: null, icon: 'utensils', color: 'orange' },
        { id: 'b-merc', name: 'Mercado', kind: 'expense', parent_id: 'b-ali', icon: 'utensils', color: 'orange' },
        { id: 'b-g2', name: 'Sítio', kind: 'expense', parent_id: null, icon: 'house', color: 'green' },
        { id: 'b-g2s', name: 'Mercado', kind: 'expense', parent_id: 'b-g2', icon: 'house', color: 'green' },
      ],
      transactions: [{ id: 't9', owner_id: ME, category_id: 'b-merc', fingerprint: 'f9' }, { id: 't10', owner_id: ME, category_id: 'b-g2s', fingerprint: 'f10' }],
    }, new Date(0))
    const current = empty()
    current.categories = [
      { id: 'c-ali', name: 'Alimentação', kind: 'expense', parent_id: null },
      { id: 'c-merc', name: 'Mercado', kind: 'expense', parent_id: 'c-ali' },
    ]
    const plan = planRestore(b, current, ME)
    // Mercado de Alimentação já existe; Mercado do Sítio é outro
    expect(plan.insert.transactions.map((t) => t.category_id)).toEqual(['c-merc', 'b-g2s'])
    expect(plan.newCategories.map((c) => [c.id, c.parent_id]).sort()).toEqual([['b-g2', null], ['b-g2s', 'b-g2'], ['b-sub', 'c-ali']])
    // o grupo novo vem antes da filha dele
    const ix = (id: string) => plan.newCategories.findIndex((c) => c.id === id)
    expect(ix('b-g2')).toBeLessThan(ix('b-g2s'))
  })
  it('cópia antiga (sem grupo) acha a categoria que mudou para dentro de um grupo', () => {
    const b = buildBackup(ME, { categories: [{ id: 'old-merc', name: 'Mercado', kind: 'expense' }],
      transactions: [{ id: 't1', owner_id: ME, category_id: 'old-merc', fingerprint: 'f1' }] }, new Date(0))
    const current = empty()
    current.categories = [{ id: 'c-ali', name: 'Alimentação', kind: 'expense', parent_id: null }, { id: 'c-merc', name: 'Mercado', kind: 'expense', parent_id: 'c-ali' }]
    const plan = planRestore(b, current, ME)
    expect(plan.newCategories).toEqual([])
    expect(plan.insert.transactions[0]?.category_id).toBe('c-merc')
  })
  it('a cópia guarda grupo, ícone e cor', () => {
    const b = buildBackup(ME, { categories: [{ id: 'x', name: 'A', kind: 'expense', parent_id: null, icon: 'house', color: 'blue', household_id: 'h' }] }, new Date(0))
    expect(b.data.categories[0]).toEqual({ id: 'x', name: 'A', kind: 'expense', parent_id: null, icon: 'house', color: 'blue' })
  })
})

describe('entradas previstas na cópia', () => {
  it('vão na cópia e voltam; conta que não existe mais perde o vínculo', () => {
    const b = buildBackup(ME, { income_plans: [{ id: 'i1', owner_id: ME, description: 'Salário', amount_cents: 100, varies: false, day: 5, account_id: 'sumiu', archived: false }] }, new Date(0))
    const plan = planRestore(b, empty(), ME)
    expect(plan.insert.income_plans).toEqual([{ id: 'i1', owner_id: ME, description: 'Salário', amount_cents: 100, varies: false, day: 5, account_id: null, archived: false }])
  })
})

describe('cópia com "A receber"', () => {
  it('guarda as pessoas e a pessoa do lançamento e da regra', () => {
    const b = buildBackup(ME, {
      people: [{ id: 'p1', owner_id: ME, name: 'Mãe Exemplo', color: 'pink', archived: false, household_id: 'h' }],
      transactions: [{ id: 't1', owner_id: ME, person_id: 'p1', person_cents: 800 }],
      category_rules: [{ id: 'r1', owner_id: ME, pattern: 'x', person_id: 'p1' }],
    }, new Date(0))
    expect(b.data.people).toEqual([{ id: 'p1', owner_id: ME, name: 'Mãe Exemplo', color: 'pink', archived: false }])
    expect(b.data.transactions[0]).toMatchObject({ person_id: 'p1', person_cents: 800 })
    expect(b.data.category_rules[0]).toMatchObject({ person_id: 'p1' })
  })
  it('restaurar: pessoa com o mesmo nome já existente é reaproveitada (sem duplicar)', () => {
    const b = buildBackup(ME, {
      people: [{ id: 'p-old', owner_id: ME, name: 'Mãe Exemplo', color: 'pink', archived: false }],
      transactions: [{ id: 't1', owner_id: ME, person_id: 'p-old', fingerprint: 'f1' }],
      category_rules: [{ id: 'r1', owner_id: ME, pattern: 'x', person_id: 'p-old' }],
    }, new Date(0))
    const current = empty()
    current.people = [{ id: 'p-new', owner_id: ME, name: 'mãe exemplo' }]
    const plan = planRestore(b, current, ME)
    expect(plan.insert.people).toEqual([])
    expect(plan.insert.transactions[0]?.person_id).toBe('p-new')
    expect(plan.insert.category_rules[0]?.person_id).toBe('p-new')
  })
})
