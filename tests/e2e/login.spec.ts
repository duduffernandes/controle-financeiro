import { expect, test } from '@playwright/test'
import { PASSWORD, USERS } from '../db/helpers'

// Login novo: nome em destaque, símbolo 3D (gráfico que sobe), "mostrar" senha; sem "Esqueci minha senha" e sem aviso de acesso restrito
test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }) })

test('login com o nome em destaque, símbolo e mostrar senha', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1, name: 'Controle Financeiro' })).toBeVisible()
  await expect(page.getByText('Fernandes Wanderley')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  await expect(page.getByText('Esqueci minha senha')).toHaveCount(0)
  await expect(page.getByText(/Acesso restrito/)).toHaveCount(0)
  await expect(page.getByTestId('marca-login')).toBeVisible()
  await expect(page.getByTestId('leao-login')).toHaveCount(0)
  await expect(page.locator('.login-pata')).toHaveCount(0)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/login-${test.info().project.name}.png` })
  const senha = page.getByLabel('Senha', { exact: true })
  await senha.fill(PASSWORD)
  await expect(senha).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Mostrar' }).click()
  await expect(senha).toHaveAttribute('type', 'text')
  await expect(page.getByRole('button', { name: 'Esconder' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/inicio-topo-${test.info().project.name}.png` })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('a página antiga de "esqueci a senha" não existe mais', async ({ page }) => {
  await page.goto('./#/esqueci-senha')
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
})
