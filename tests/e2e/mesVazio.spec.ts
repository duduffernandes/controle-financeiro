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
  // Topo: texto curto, numa linha, dentro da caixa (02/01/27)
  const topo = page.getByRole('link', { name: /^Sem gastos ainda · ver a análise/ })
  await expect(topo).toBeVisible()
  const caixa = await topo.evaluate((a) => { const d = a.closest('div')?.getBoundingClientRect(); const r = a.getBoundingClientRect(); return { fits: d ? r.right <= d.right + 1 : false, oneLine: r.height < 30 } })
  expect(caixa).toEqual({ fits: true, oneLine: true })
  await expect(page.getByText(/100%/)).toHaveCount(0)
  await expect(page.getByText(/^Sem gastos ainda este mês/)).toHaveCount(2) // Mês × média e Categorias × média da Análise rápida
})
