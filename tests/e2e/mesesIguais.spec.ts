import { expect, test } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'

// Um número de meses em todo o app (02/01/27): o "Comparar com" muda a média E o que os gráficos mostram.
test('"Comparar com: 6 meses" vale para Análise rápida, Análise, Casa e Evolução', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = (await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2026-06-01' })
    .select('id').single<{ id: string }>()).data?.id
  await edu.from('transactions').insert({ kind: 'expense', scope: 'personal', account_id: acc, date: todayInSaoPaulo(), description: 'Padaria exemplo', amount_cents: 1000 })
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.getByRole('button', { name: /Média de 3 meses/ }).click()
  await page.getByRole('slider').fill('6')
  await page.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.getByRole('button', { name: /Média de 6 meses/ })).toBeVisible()
  await page.goto('./#/analise')
  await expect(page.getByRole('region', { name: /por mês · últimos 7 meses/ })).toBeVisible()
  await page.goto('./#/analise?aba=evolucao')
  await expect(page.getByRole('radio', { name: '7 meses (Início)' })).toHaveAttribute('aria-checked', 'true')
  await page.goto('./#/casa')
  await expect(page.getByRole('region', { name: 'Últimos 7 meses' })).toBeVisible()
})
