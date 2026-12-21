import { expect, test } from '@playwright/test'
import { PASSWORD, USERS } from '../db/helpers'

test('Camila entra, vê o aviso de privacidade, recarrega sem erro e sai limpando os dados', async ({ page }) => {
  await page.goto('./')
  await expect(page).toHaveURL(/#\/entrar$/)
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()

  await page.getByLabel('E-mail').fill(USERS.camila)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(page.getByRole('heading', { name: 'Olá, Camila' })).toBeVisible()
  await expect(page.getByText('Eduardo pode ver seus dados pessoais (sem editar).')).toBeVisible()

  // Navegação e recarga em rota interna não dão 404.
  await page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true }).getByRole('link', { name: 'Ajustes' }).click()
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible()
  // Camila não é administradora: não vê a seção de permissões.
  await expect(page.getByRole('heading', { name: 'Permissões entre os membros' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Sair deste aparelho' }).click()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  const keys = await page.evaluate(() => Object.keys(localStorage))
  expect(keys.filter((k) => k !== 'cf-prefs')).toEqual([])
})

test('Eduardo (administrador) vê a seção de permissões, bloqueada até ativar as duas etapas', async ({ page }) => {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Olá, Eduardo' })).toBeVisible()
  await expect(page.getByText('Camila não vê seus dados pessoais.', { exact: false })).toBeVisible()

  await page.goto('./#/ajustes')
  await expect(page.getByRole('heading', { name: 'Permissões entre os membros' })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Eu vejo os dados pessoais de Camila' })).toBeChecked()
  await expect(page.getByRole('switch', { name: 'Eu vejo os dados pessoais de Camila' })).toBeDisabled()
})

test('senha errada mostra mensagem clara e não entra', async ({ page }) => {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.intruso)
  await page.getByLabel('Senha').fill('errada-123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible()
})

test('intruso logado não vê dados de ninguém', async ({ page }) => {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.intruso)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByText('você ainda não faz parte de uma casa', { exact: false })).toBeVisible()
})
