import { expect, type Page } from '@playwright/test'

// Filtros dos Lançamentos: no computador ficam na coluna ao lado; no celular, na janela "Filtros".
export async function comFiltros(page: Page, mexer: (area: ReturnType<Page['getByRole']>) => Promise<void>) {
  const wide = (page.viewportSize()?.width ?? 0) >= 1024
  if (wide) {
    await mexer(page.getByRole('complementary', { name: 'Filtros, resumo e ações' }))
    return
  }
  await page.getByRole('button', { name: /^Filtros/ }).click()
  const dlg = page.getByRole('dialog', { name: 'Filtros' })
  await expect(dlg).toBeVisible()
  await mexer(dlg)
  await dlg.getByRole('button', { name: /^Ver \d+ lançamento|^Ver lançamentos|^Fechar/ }).first().click()
  await expect(dlg).toBeHidden()
}

export const origem = (page: Page, nome: 'Tudo' | 'Conta corrente' | 'Cartões') =>
  comFiltros(page, (a) => a.getByRole('radio', { name: nome }).click())
