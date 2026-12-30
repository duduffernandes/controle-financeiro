import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS } from '../db/helpers'

// Redesenho: ordem nova do menu e nomes "Planejamento"/"Planos" e "Importar arquivo"
async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }) })

test('menu do computador: Início, Análise, Lançamentos, Planejamento, Casa; Importar arquivo', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador-1440', 'só no computador')
  await login(page)
  const nav = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true })
  await expect(nav.getByRole('link')).toHaveText(['Início', 'Análise', 'Lançamentos', 'Planejamento', 'Casa'])
  await expect(page.getByRole('link', { name: 'Importar arquivo' })).toBeVisible()
  await expect(page.getByText('Importar extrato')).toHaveCount(0)
})

test('barra do celular: Início, Análise, +, Lançamentos, Planos, Casa', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-390', 'só no celular')
  await login(page)
  const bar = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true })
  await expect(bar.getByRole('link')).toHaveText([/Início/, /Análise/, /Lançamentos/, /Planos/, /Casa/])
  await expect(bar.getByRole('link', { name: 'Planejamento' })).toBeVisible()
  await bar.getByRole('button', { name: /Novo lançamento|Adicionar/ }).click()
  await expect(page.getByRole('link', { name: 'Importar arquivo' })).toBeVisible()
})

test('letra "Maior" deste aparelho: telas principais sem rolagem lateral', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-390', 'só no celular')
  await page.addInitScript(() => localStorage.setItem('cf-prefs', JSON.stringify({ fontScale: 'maior' })))
  await login(page)
  expect(await page.evaluate(() => document.documentElement.style.fontSize)).toBe('125%')
  for (const path of ['#/', '#/analise', '#/lancamentos', '#/planejar', '#/casa', '#/contas', '#/ajustes', '#/importar']) {
    await page.goto(`./${path}`)
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true)
  }
})
