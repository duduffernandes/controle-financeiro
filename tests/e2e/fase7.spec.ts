import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'

async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.camila)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

test.beforeEach(async () => {
  await resetFixtures()
  const c = await signIn('camila')
  const acc = (await c.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Conta da Camila', type: 'checking', reference_balance_cents: 100000, reference_date: '2020-01-01' }).select('id').single<{ id: string }>()).data
  const r = await c.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: todayInSaoPaulo(), amount_cents: 4590, description: '=Farmácia; centro', account_id: acc?.id },
    { kind: 'income', scope: 'personal', date: todayInSaoPaulo(), amount_cents: 300000, description: 'Salário', account_id: acc?.id },
  ])
  if (r.error) throw r.error
})

test('seus dados: baixar cópia e planilha, excluir e restaurar', async ({ page }) => {
  await login(page)
  await page.goto('./#/ajustes?aba=dados')

  let dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Baixar lançamentos (planilha CSV)' }).click()
  const csv = readFileSync(await (await dl).path(), 'utf8')
  expect(csv).toContain(`"'=Farmácia; centro";-45,90;Gasto;Pessoal`)
  expect(csv).toContain('Salário;3000,00;Receita')

  dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Baixar cópia completa (JSON)' }).click()
  const file = await dl
  expect(file.suggestedFilename()).toMatch(/^controle-financeiro-copia-\d{4}-\d{2}-\d{2}\.json$/)
  const path = await file.path()

  // Excluir pede confirmação digitada
  await page.getByRole('button', { name: 'Excluir meus dados…' }).click()
  const confirm = page.getByRole('button', { name: 'Excluir definitivamente' })
  await expect(confirm).toBeDisabled()
  await page.getByLabel('Para confirmar, digite EXCLUIR').fill('EXCLUIR')
  await confirm.click()
  await expect(page.getByText('Seus dados pessoais foram excluídos.')).toBeVisible()
  await page.goto('./#/lancamentos')
  await expect(page.getByText('Salário')).toHaveCount(0)

  // Restaurar
  await page.goto('./#/ajustes?aba=dados')
  await page.locator('input[type=file]').setInputFiles(path)
  const preview = page.getByRole('region', { name: 'Prévia da restauração' })
  await expect(preview).toContainText('lançamentos: 2')
  await expect(preview).toContainText('contas: 1')
  await preview.getByRole('button', { name: 'Restaurar' }).click()
  await expect(page.getByText(/itens restaurados/)).toBeVisible()
  await page.goto('./#/lancamentos')
  await expect(page.getByRole('link', { name: /^Salário/ }).first()).toBeVisible()

  // De novo: nada a fazer
  await page.goto('./#/ajustes?aba=dados')
  await page.locator('input[type=file]').setInputFiles(path)
  await expect(page.getByText('Já está tudo aqui. Nada a restaurar.')).toBeVisible()
})
