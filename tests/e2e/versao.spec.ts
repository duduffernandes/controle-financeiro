import { expect, test } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures } from '../db/helpers'

// Versão do app em Ajustes + aviso "App atualizado" uma vez por versão, por aparelho (dados fictícios)
test('versão em Ajustes e aviso de atualização uma vez', async ({ page }) => {
  await resetFixtures()
  // Aparelho que já viu uma versão antiga
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('cf-test-seeded')) {
      sessionStorage.setItem('cf-test-seeded', '1')
      localStorage.setItem('cf-prefs', JSON.stringify({ seenVersion: '2000.01.01 · 0000000' }))
    }
  })
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()

  const aviso = page.getByRole('status').filter({ hasText: /App atualizado para a versão \d{4}\.\d{2}\.\d{2}/ })
  await expect(aviso).toBeVisible()
  await aviso.getByRole('link', { name: 'Ver o que mudou ›' }).click()
  await expect(page).toHaveURL(/ajustes\?novidades=1/)
  const versao = page.getByRole('region', { name: /^Versão \d{4}\.\d{2}\.\d{2}/ })
  await expect(versao).toBeVisible()
  await expect(versao).toContainText('Publicada em')
  await expect(versao.getByText(/Versão do app em Ajustes/)).toBeVisible() // "O que mudou" aberto

  // Recarregar: o aviso não volta (já foi visto neste aparelho)
  await page.reload()
  await page.goto('./#/')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await expect(page.getByText(/App atualizado para a versão/)).toHaveCount(0)
})
