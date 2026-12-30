import { origem } from './lancFiltros'
import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

test.describe.configure({ mode: 'serial' })

test('busca acha por categoria, "sem categoria" e oferece buscar em todos os meses', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const fuel = await edu.from('categories').select('id').eq('name', 'Combustível').single<{ id: string }>()
  const today = todayInSaoPaulo()
  const old = `${shiftMonth(monthOf(today), -2)}-10`
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 12000, account_id: acc.data?.id, category_id: fuel.data?.id, description: 'Posto Exemplo' },
    { kind: 'expense', scope: 'personal', date: old, amount_cents: 9000, account_id: acc.data?.id, category_id: fuel.data?.id, description: 'Posto Antigo' },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 3000, account_id: acc.data?.id, description: 'Loja Sem Nada' },
  ])
  await login(page)
  await page.goto('./#/lancamentos')
  await page.getByLabel('Buscar').fill('transporte')
  await expect(page.getByText('Posto Exemplo')).toBeVisible()
  await expect(page.getByText('Loja Sem Nada')).toHaveCount(0)
  await page.getByRole('button', { name: /Buscar em todos os meses \(1 resultado/ }).click()
  await expect(page.getByText('Posto Antigo')).toBeVisible()
  await page.getByRole('button', { name: 'Só este mês' }).click()
  await expect(page.getByText('Posto Antigo')).toHaveCount(0)
  await page.getByLabel('Buscar').fill('sem categoria')
  await expect(page.getByText('Loja Sem Nada')).toBeVisible()
  await expect(page.getByText('Posto Exemplo')).toHaveCount(0)
})

test('Lançamentos por origem: conta corrente sem compras do cartão; cartões por fatura com o total', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const card = await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão Exemplo', closing_day: 30, due_day: 6, payment_account_id: acc.data?.id }).select('id').single<{ id: string }>()
  const today = todayInSaoPaulo()
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 4000, account_id: acc.data?.id, description: 'Pix Padaria' },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 25000, card_id: card.data?.id, description: 'Compra no Cartão' },
    { kind: 'refund', scope: 'personal', date: today, amount_cents: 5000, card_id: card.data?.id, description: 'Estorno Loja' },
  ])
  await login(page)
  await page.goto('./#/lancamentos')
  await origem(page, 'Conta corrente')
  await expect(page.getByText('Pix Padaria')).toBeVisible()
  await expect(page.getByText('Compra no Cartão')).toHaveCount(0)
  await origem(page, 'Cartões')
  await expect(page.getByText('Compra no Cartão')).toBeVisible()
  await expect(page.getByText('Pix Padaria')).toHaveCount(0)
  await expect(page.getByText(/Fatura que vence em/).first()).toBeVisible()
  const resumo = page.getByRole('region', { name: /^Resumo da fatura/ })
  await expect(resumo.getByText('R$ 200,00')).toBeVisible()
  await origem(page, 'Tudo')
  await expect(page.getByText('Pix Padaria')).toBeVisible()
  await expect(page.getByText('Compra no Cartão')).toBeVisible()
})

test('A revisar em lote: um toque categoriza o grupo e cria a regra', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const today = todayInSaoPaulo()
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 4500, account_id: acc.data?.id, description: 'AMAZON BR *A', needs_review: true },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 5500, account_id: acc.data?.id, description: 'AMAZON BR *B', needs_review: true },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 1000, account_id: acc.data?.id, description: 'Loja Desconhecida', needs_review: true },
  ])
  await login(page)
  await page.goto('./#/lancamentos?revisar=1')
  const grupo = page.getByRole('listitem').filter({ hasText: 'AMAZON BR *A' })
  await expect(grupo).toContainText('2 lançamentos')
  await expect(grupo.getByRole('radio', { checked: true }).first()).toContainText('Compras online') // sugestão
  await expect(grupo.getByRole('checkbox', { name: 'Lembrar para as próximas compras aqui' })).toBeChecked()
  await page.getByRole('button', { name: 'Salvar os 2' }).click()
  await expect(page.getByText('2 lançamentos revisados.')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'AMAZON BR' })).toHaveCount(0)
  await expect(page.getByRole('listitem').filter({ hasText: 'Loja Desconhecida' })).toBeVisible()
  const rules = await edu.from('category_rules').select('pattern')
  expect(rules.data?.map((r) => r.pattern)).toContain('amazon br')
})

test('Entradas previstas: sugestão a partir das receitas, criar e ela vira entrada cadastrada', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const m = monthOf(todayInSaoPaulo())
  await edu.from('transactions').insert([
    { kind: 'income', scope: 'personal', date: `${shiftMonth(m, -2)}-05`, amount_cents: 400000, account_id: acc.data?.id, description: 'EMPRESA EXEMPLO SALARIO' },
    { kind: 'income', scope: 'personal', date: `${shiftMonth(m, -1)}-05`, amount_cents: 400000, account_id: acc.data?.id, description: 'EMPRESA EXEMPLO SALARIO' },
  ])
  await login(page)
  await page.goto('./#/planejar?aba=entradas')
  await expect(page.getByRole('heading', { name: 'Encontramos entradas que se repetem' })).toBeVisible()
  await page.getByRole('button', { name: 'Criar entrada EMPRESA EXEMPLO SALARIO' }).click()
  await page.getByLabel('Nome').fill('Salário')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Entrada cadastrada.')).toBeVisible()
  const lista = page.getByRole('list', { name: 'Entradas previstas' })
  await expect(lista).toContainText('Salário')
  await expect(lista).toContainText('Todo dia 5')
  await expect(page.getByRole('heading', { name: 'Encontramos entradas que se repetem' })).toHaveCount(0)
})

test('alerta no topo do Início e no sino quando o saldo não cobre uma conta', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const today = todayInSaoPaulo()
  const plus = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
  await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 10000, reference_date: today })
  await edu.from('bills').insert({ scope: 'personal', description: 'Aluguel Exemplo', amount_cents: 50000, first_due: plus(3), recurrence: 'monthly' })
  await edu.from('income_plans').insert({ description: 'Salário', amount_cents: 100000, day: Number(plus(20).slice(8)) })
  await login(page)
  const alerta = page.getByRole('region', { name: /Alertas/ }).getByRole('link', { name: /O saldo pode não cobrir: Aluguel Exemplo/ })
  await expect(alerta).toBeVisible()
  await expect(alerta).toContainText('faltam R$ 400,00')
  await page.getByRole('button', { name: /^Avisos:/ }).click()
  await expect(page.getByRole('dialog', { name: 'Avisos' }).getByRole('link', { name: /O saldo pode não cobrir: Aluguel Exemplo/ })).toBeVisible()
})

test('contas fixas encontradas no extrato: criar já preenchido ou dispensar', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const m = monthOf(todayInSaoPaulo())
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: `${shiftMonth(m, -2)}-10`, amount_cents: 12000, account_id: acc.data?.id, description: 'ACADEMIA EXEMPLO' },
    { kind: 'expense', scope: 'personal', date: `${shiftMonth(m, -1)}-10`, amount_cents: 12000, account_id: acc.data?.id, description: 'ACADEMIA EXEMPLO' },
    { kind: 'expense', scope: 'personal', date: `${shiftMonth(m, -2)}-15`, amount_cents: 8000, account_id: acc.data?.id, description: 'CURSO EXEMPLO' },
    { kind: 'expense', scope: 'personal', date: `${shiftMonth(m, -1)}-15`, amount_cents: 8000, account_id: acc.data?.id, description: 'CURSO EXEMPLO' },
  ])
  await login(page)
  await page.goto('./#/planejar?aba=contas')
  await expect(page.getByRole('heading', { name: 'Encontramos contas que se repetem' })).toBeVisible()
  await page.getByRole('button', { name: 'Agora não: CURSO EXEMPLO' }).click()
  await expect(page.getByRole('button', { name: 'Agora não: CURSO EXEMPLO' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Criar conta ACADEMIA EXEMPLO' }).click()
  await expect(page.getByLabel('Nome')).toHaveValue('ACADEMIA EXEMPLO')
  await expect(page.getByLabel('Valor', { exact: true })).toHaveValue('120,00')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Conta cadastrada.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Encontramos contas que se repetem' })).toHaveCount(0)
})

test('Parcelas: resumo das que terminam nos próximos meses', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const card = await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão Exemplo', closing_day: 30, due_day: 6 }).select('id').single<{ id: string }>()
  const today = todayInSaoPaulo()
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 10000, card_id: card.data?.id, description: 'LOJA A', installment_number: 4, installment_total: 5 },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 5000, card_id: card.data?.id, description: 'LOJA B', installment_number: 9, installment_total: 10 },
  ])
  await login(page)
  await page.goto('./#/planejar?aba=parcelas')
  const resumo = page.getByRole('region', { name: 'Parcelas que terminam nas próximas 6 faturas' })
  await expect(resumo).toContainText('acabam 2 parcelas')
  await expect(resumo).toContainText('R$ 150,00')
})
