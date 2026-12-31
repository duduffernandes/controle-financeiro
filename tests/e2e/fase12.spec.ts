import AxeBuilder from '@axe-core/playwright'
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

test('Metas: quanto dá para guardar por mês, dividido entre as metas', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  await edu.from('income_plans').insert({ description: 'SALARIO EXEMPLO', amount_cents: 1000000, varies: false, day: 5, account_id: acc.data?.id })
  const now = monthOf(todayInSaoPaulo())
  // Três meses completos com R$ 6.000 de gasto cada
  await edu.from('transactions').insert([1, 2, 3].map((k) => ({
    kind: 'expense', scope: 'personal', date: `${shiftMonth(now, -k)}-10`, amount_cents: 600000, account_id: acc.data?.id, description: 'GASTO EXEMPLO', needs_review: false,
  })))
  await edu.from('goals').insert({ scope: 'personal', name: 'Reserva fictícia', target_cents: 5000000 })
  await login(page)
  await page.goto('./#/planejar?aba=metas')
  const box = page.getByRole('region', { name: 'Quanto dá para guardar por mês' })
  await expect(box).toContainText('Entradas previstas')
  await expect(box).toContainText('R$ 10.000,00')
  await expect(box).toContainText('R$ 6.000,00')
  await expect(box.getByRole('listitem').filter({ hasText: 'Reserva fictícia' })).toContainText('R$ 4.000,00/mês')
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(' | ')}`)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('Consolidado: o total do dia não soma o pagamento da fatura junto com as compras', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const card = await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão', closing_day: 3, due_day: 10, payment_account_id: acc.data?.id }).select('id').single<{ id: string }>()
  const day = `${monthOf(todayInSaoPaulo())}-01`
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: day, amount_cents: 10000, card_id: card.data?.id, account_id: null, description: 'COMPRA EXEMPLO', needs_review: false },
    { kind: 'card_payment', scope: 'personal', date: day, amount_cents: 50000, card_id: card.data?.id, account_id: acc.data?.id, description: 'PAGAMENTO FATURA', needs_review: false },
  ])
  await login(page)
  await page.goto('./#/lancamentos')
  const header = page.locator('ol > li').first().locator('div').first()
  await expect(header).toContainText('R$ 100,00')
  await page.goto('./#/lancamentos?origem=conta')
  await expect(page.locator('ol > li').first().locator('div').first()).toContainText('R$ 500,00')
})

test('detalhamento ao lado da descrição e saldo do dia em Conta corrente', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const day = `${monthOf(todayInSaoPaulo())}-01`
  const tx = await edu.from('transactions').insert({ kind: 'expense', scope: 'personal', date: day, amount_cents: 30000, account_id: acc.data?.id, description: 'LOJA EXEMPLO CIDADEBR', needs_review: false }).select('id').single<{ id: string }>()
  await login(page)
  await page.goto(`./#/lancamentos/${tx.data?.id ?? ''}`)
  await page.getByLabel('Detalhamento (opcional)').fill('Presente fictício')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Lançamento atualizado.')).toBeVisible()
  await expect(page.getByRole('link', { name: /Loja Exemplo Cidadebr — Presente fictício/ })).toBeVisible()
  await page.getByLabel('Buscar').fill('presente')
  await expect(page.getByRole('link', { name: /Loja Exemplo Cidadebr/ })).toBeVisible()
  await page.goto('./#/lancamentos?origem=conta')
  const header = page.locator('ol > li').first().locator('div').first()
  await expect(header).toContainText('R$ 300,00')
  await expect(header).toContainText('saldo R$ 700,00')
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(' | ')}`)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
