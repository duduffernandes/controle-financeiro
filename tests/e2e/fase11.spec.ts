import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { fakeItauInvoicePdf } from './fakePdf'

async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

test.describe.configure({ mode: 'serial' })

test('Parcelas e faturas por cartão: filtro, limite, parcelas que terminam e simulador', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const a = await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão A', closing_day: 30, due_day: 6, credit_limit_cents: 500000 }).select('id').single<{ id: string }>()
  const b = await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão B', closing_day: 15, due_day: 25 }).select('id').single<{ id: string }>()
  const today = todayInSaoPaulo()
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 10000, card_id: a.data?.id, description: 'TV EXEMPLO', installment_number: 2, installment_total: 5 },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 3000, card_id: b.data?.id, description: 'FONE EXEMPLO', installment_number: 1, installment_total: 3 },
  ])
  await login(page)
  await page.goto('./#/planejar?aba=parcelas')
  await expect(page.getByRole('heading', { name: 'Todos os cartões' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Cartão A', level: 3 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Cartão B', level: 3 })).toBeVisible()

  // Só o cartão A
  await page.getByRole('radio', { name: 'Cartão A' }).click()
  await expect(page).toHaveURL(new RegExp(`cartao=${a.data?.id ?? ''}`))
  await expect(page.getByRole('heading', { name: 'Cartão B', level: 3 })).toHaveCount(0)
  const bloco = page.getByRole('region', { name: 'Cartão A' })
  await expect(bloco.getByText('Dia 31', { exact: true })).toBeVisible() // melhor dia = fechamento + 1
  // Limite 5.000; usado = fatura aberta (100) + 3 parcelas futuras (300) = 400
  await expect(bloco).toContainText('disponível R$ 4.600,00')
  await bloco.getByText('Faturas e parcelamentos').click()
  const tv = bloco.getByRole('listitem').filter({ hasText: 'TV EXEMPLO' })
  await expect(tv).toContainText('2 de 5 já faturadas')
  await expect(tv).toContainText('ainda faltam R$ 300,00')
  await expect(page.getByRole('region', { name: 'Terminam logo' })).toContainText('Cartão A: acaba 1 parcela')

  // Simulador: R$ 1.000 em 2x
  const sim = page.getByRole('region', { name: 'Posso parcelar?' })
  await sim.getByLabel('Cartão').selectOption({ label: 'Cartão A' })
  await sim.getByLabel('Valor total em R$').fill('1.000,00')
  await sim.getByLabel('Número de parcelas').selectOption('2')
  await expect(sim).toContainText(/Limite depois\s*R\$ 3\.600,00/)
  // Acessibilidade (WCAG AA) com dados, no claro
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(' | ')}`)).toEqual([])

  // A fatura leva aos lançamentos daquela fatura
  await bloco.getByRole('link', { name: /Ver os lançamentos da fatura de Cartão A/ }).first().click()
  await expect(page).toHaveURL(/origem=cartoes.*fatura=\d{4}-\d{2}/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('limite da fatura em PDF é guardado no cartão ao importar', async ({ page }, info) => {
  const last4 = info.project.name.includes('390') ? '1401' : '1402'
  await resetFixtures()
  const edu = await signIn('eduardo')
  await edu.from('cards').insert({ institution: 'Itaú', nickname: 'Cartão Limite', last4, closing_day: 30, due_day: 7 })
  await login(page)
  await page.goto('./#/importar')
  await page.getByRole('radiogroup', { name: 'De onde é o arquivo?' }).getByRole('radio', { name: 'Cartão Limite' }).click()
  await page.getByLabel('Escolher arquivo OFX, CSV, PDF ou Excel')
    .setInputFiles({ name: 'fatura-ficticia.pdf', mimeType: 'application/pdf', buffer: fakeItauInvoicePdf(last4, '8.000,00') })
  await expect(page.getByText('Limite total de crédito no arquivo:')).toContainText('R$ 8.000,00')
  await expect(page.getByLabel('Guardar este limite no cartão')).toBeChecked()
  await page.getByRole('button', { name: /^Importar \d+ lançamento/ }).click()
  await expect(page.getByRole('button', { name: 'Importar outro arquivo' })).toBeVisible()
  await page.goto('./#/contas?aba=cartoes')
  await expect(page.getByText(/do limite de R\$ 8\.000,00/)).toBeVisible()
})
