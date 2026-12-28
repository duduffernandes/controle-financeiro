import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /Olá/ })).toBeVisible()
}

test.describe.configure({ mode: 'serial' })

test('busca acha por categoria, "sem categoria" e oferece buscar em todos os meses', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const fuel = await edu.from('categories').select('id').eq('name', 'Combustível').single<{ id: string }>()
  const today = todayInSaoPaulo()
  const old = `${shiftMonth(monthOf(today), -2)}-10`
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 12000, account_id: acc.data?.id, category_id: fuel.data?.id, description: 'Posto Exemplo' },
    { kind: 'expense', scope: 'personal', date: old, amount_cents: 9000, account_id: acc.data?.id, category_id: fuel.data?.id, description: 'Posto Antigo' },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 3000, account_id: acc.data?.id, description: 'Loja Sem Nada' },
  ])
  await login(page)
  await page.goto('./#/lancamentos')
  await page.getByLabel('Buscar').fill('transporte')
  await expect(page.getByText('Posto Exemplo')).toBeVisible()
  await expect(page.getByText('Loja Sem Nada')).toHaveCount(0)
  await page.getByRole('button', { name: /Buscar em todos os meses \(1 resultado/ }).click()
  await expect(page.getByText('Posto Antigo')).toBeVisible()
  await page.getByRole('button', { name: 'Só este mês' }).click()
  await expect(page.getByText('Posto Antigo')).toHaveCount(0)
  await page.getByLabel('Buscar').fill('sem categoria')
  await expect(page.getByText('Loja Sem Nada')).toBeVisible()
  await expect(page.getByText('Posto Exemplo')).toHaveCount(0)
})
