import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

// Melhorias visuais (31/12/26): parcelas em destaque, nome limpo, tipo no lugar do vazio, aviso de parcela
// que termina e caixas do Início com a mesma altura. Dados fictícios.
async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/melhorias-${name}-${test.info().project.name}.png`, fullPage: true })
}
const wide = () => test.info().project.name === 'computador-1440'
const today = todayInSaoPaulo()
const month = monthOf(today)
const d1 = (m: string) => `${m}-01`

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const cats = (await edu.from('categories').select('id, name')).data as { id: string; name: string }[]
  const cat = (n: string) => cats.find((c) => c.name === n)?.id ?? null
  const acc = await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Conta Principal', type: 'checking', reference_balance_cents: 500000, reference_date: d1(shiftMonth(month, -3)) }).select('id').single<{ id: string }>()
  const a = acc.data?.id
  const rows = [
    // Compra em 4×, a 2ª parcela neste mês
    { kind: 'expense', date: d1(shiftMonth(month, -1)), amount_cents: 17850, account_id: a, description: 'LOJA DOS PRESENTES', installment_number: 1, installment_total: 4, category_id: cat('Mercado') },
    { kind: 'expense', date: d1(month), amount_cents: 17850, account_id: a, description: 'LOJA DOS PRESENTES', installment_number: 2, installment_total: 4, category_id: cat('Mercado') },
    // Última parcela neste mês: aviso verde
    { kind: 'expense', date: d1(month), amount_cents: 166900, account_id: a, description: 'CP *FARMACIA EXEMPLO', installment_number: 2, installment_total: 2, category_id: cat('Mercado') },
    { kind: 'income', date: d1(month), amount_cents: 10000, account_id: a, description: 'PIX TRANSF FULANO S', category_id: cat('Salário') },
    { kind: 'expense', date: d1(month), amount_cents: 1500, account_id: a, description: 'PIX QRS FULANO PERE', category_id: cat('Mercado') },
    { kind: 'expense', date: d1(shiftMonth(month, -1)), amount_cents: 90000, account_id: a, description: 'Mercado exemplo', category_id: cat('Mercado') },
    { kind: 'expense', date: d1(shiftMonth(month, -2)), amount_cents: 80000, account_id: a, description: 'Mercado exemplo', category_id: cat('Mercado') },
  ]
  const ins = await edu.from('transactions').insert(rows.map((r) => ({ scope: 'personal', card_id: null, needs_review: false, ...r })))
  expect(ins.error?.message ?? null).toBeNull()
})
test.afterAll(async () => { await resetFixtures() })

test('parcelas em destaque, nome limpo e tipo no lugar do vazio', async ({ page }) => {
  await login(page)
  await page.goto('./#/lancamentos')
  const loja = page.getByRole('link', { name: /Loja dos Presentes/ })
  await expect(loja).toContainText('Parcela 2 de 4')
  await expect(loja).toContainText('Faltam 2')
  await expect(loja).toContainText('De R$ 714,00')
  const farm = page.getByRole('link', { name: /Farmácia Exemplo/ })
  await expect(farm).toContainText('Última parcela · Termina este mês')
  await expect(farm).toContainText('CP *FARMACIA EXEMPLO')
  await expect(page.getByRole('link', { name: /Pix · Fulano S/ })).toContainText('Entrada')
  await shot(page, 'lancamentos')

  // Filtro "Só compras parceladas" com o resumo
  if (wide()) await page.getByLabel('Só compras parceladas').check()
  else {
    await page.getByRole('button', { name: /^Filtros/ }).click()
    await page.getByRole('dialog', { name: 'Filtros' }).getByLabel('Só compras parceladas').check()
    await page.getByRole('dialog', { name: 'Filtros' }).getByRole('button', { name: /^Ver / }).click()
  }
  await expect(page.getByRole('link', { name: /Pix · Fulano/ })).toHaveCount(0)
  await expect(page.getByText('Ainda falta pagar')).toBeVisible()
  await expect(page.getByRole('region', { name: /Resumo/ })).toContainText('R$ 357,00')

  // Tocar abre a compra inteira, parcela por parcela
  await page.getByRole('link', { name: /Loja dos Presentes/ }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByRole('region', { name: 'Compra parcelada' })).toContainText('Total R$ 714,00 em 4×')
  await expect(dlg.getByRole('listitem')).toHaveCount(4)
  await expect(dlg.getByRole('listitem').nth(3)).toContainText('Prevista')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('aviso verde da parcela que termina leva às parceladas', async ({ page }) => {
  await login(page)
  const alertas = page.getByRole('region', { name: /^Alertas/ })
  const ok = alertas.getByRole('link', { name: /1 compra parcelada termina este mês/ })
  await expect(ok).toContainText('sobram R$ 1.669,00 por mês')
  await shot(page, 'inicio')
  await ok.click()
  await expect(page).toHaveURL(/parcelados=1/)
  await expect(page.getByRole('link', { name: /Pix · Fulano/ })).toHaveCount(0)
})

test('Início no computador: caixas da mesma linha com a mesma altura', async ({ page }) => {
  test.skip(!wide(), 'só no computador (no celular é uma caixa por vez)')
  await login(page)
  const row = page.getByRole('group', { name: 'Gráficos da análise rápida' })
  await expect(row.getByRole('region', { name: 'Pra onde foi' })).toBeVisible()
  const heights = await row.locator('[aria-roledescription="slide"]').evaluateAll((els) => els.slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().height)))
  expect(new Set(heights).size).toBe(1)
  await expect(page.getByRole('region', { name: 'Mês contra a média' })).toContainText(/acima|abaixo|Dentro|novo|Cedo para comparar/)
})
