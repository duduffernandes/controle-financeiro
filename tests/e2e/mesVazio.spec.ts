import { expect, test } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'

// Mês em andamento sem nenhum gasto (ex.: dia 1º): nada de "−100%". Dados fictícios.
const today = todayInSaoPaulo()
const monthsAgo = (n: number, day: number) => {
  const [y, m] = today.split('-').map(Number) as [number, number]
  const t = y * 12 + (m - 1) - n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

test('mês sem gastos ainda: "Sem gastos ainda este mês" no topo e na Análise rápida', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = (await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: monthsAgo(4, 1) })
    .select('id').single<{ id: string }>()).data?.id
  await edu.from('transactions').insert([1, 2, 3].map((n) => ({ kind: 'expense', scope: 'personal', account_id: acc, date: monthsAgo(n, 1), description: 'Mercado exemplo', amount_cents: 15000 })))
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('link', { name: /Sem gastos ainda este mês/ })).toBeVisible()
  await expect(page.getByText(/100%/)).toHaveCount(0)
  await expect(page.getByText(/^Sem gastos ainda este mês/)).toHaveCount(3)
})
