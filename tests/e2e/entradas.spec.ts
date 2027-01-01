import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'

// Entradas que se repetem (saldo previsto sem entradas cadastradas) e Reembolso no A revisar (02/01/27). Dados fictícios.
async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const today = todayInSaoPaulo()
const monthsAgo = (n: number, day: number) => {
  const [y, m] = today.split('-').map(Number) as [number, number]
  const t = y * 12 + (m - 1) - n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

test.describe.configure({ mode: 'serial' })
let acc = ''
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  acc = (await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: monthsAgo(4, 1) })
    .select('id').single<{ id: string }>()).data?.id ?? ''
  const inc = (date: string, description: string, amount_cents: number) => ({ kind: 'income', scope: 'personal', account_id: acc, date, description, amount_cents })
  await edu.from('transactions').insert([
    ...[1, 2, 3].map((n) => inc(monthsAgo(n, 10), 'SALARIO EMPRESA FICTICIA', 500000)),
    // Pix entre as próprias contas (nome da pessoa) e resgate nunca viram "entrada que se repete"
    ...[1, 2, 3].map((n) => inc(monthsAgo(n, 12), 'PIX TRANSF EDUARDO TESTE', 200000)),
    ...[1, 2].map((n) => inc(monthsAgo(n, 20), 'RESGATE CDB FICTICIO', 90000)),
  ])
})

test('Entradas: sugere só o salário e o saldo previsto usa ele', async ({ page }) => {
  await login(page)
  await page.goto('./#/planejar?aba=entradas')
  const sug = page.getByRole('region', { name: 'Encontramos entradas que se repetem' })
  await expect(sug.getByRole('button', { name: /Criar entrada .*sal[aá]rio empresa/i })).toBeVisible()
  await expect(sug.getByText(/eduardo teste/i)).toHaveCount(0)
  await expect(sug.getByText(/resgate/i)).toHaveCount(0)
  await expect(page.getByText(/usa só as entradas que se repetem/)).toBeVisible()
  await page.goto('./#/')
  await expect(page.getByRole('link', { name: /Conta com 1 entrada que se repete/ })).toHaveCount(1)
})

test('A revisar: entrada com categoria de gasto abre "reembolso" e vira Reembolso', async ({ page }) => {
  const edu = await signIn('eduardo')
  const cat = (await edu.from('categories').select('id').eq('kind', 'expense').is('parent_id', null).order('name').limit(1).single<{ id: string }>()).data?.id
  const batch = (await edu.from('import_batches').insert({ account_id: acc, format: 'csv' }).select('id').single<{ id: string }>()).data?.id
  const row = (await edu.from('transactions').insert({ kind: 'income', scope: 'personal', account_id: acc, date: today, description: 'PIX DEVOLUCAO COMPRA FICTICIA',
    amount_cents: 3000, category_id: cat, needs_review: true, import_batch_id: batch }).select('id').single<{ id: string }>()).data?.id
  await login(page)
  await page.goto(`./#/lancamentos?aba=revisar&lote=${batch}`)
  const grupo = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Pix · Devolucao Compra Ficticia' }) })
  await expect(grupo.getByRole('button', { name: 'Isto é reembolso de um gasto' })).toHaveAttribute('aria-pressed', 'true')
  await expect(grupo.getByLabel(/Categoria do reembolso/)).toHaveValue(cat ?? '')
  await grupo.getByRole('button', { name: /^Confirmar \(1\)/ }).click()
  await expect(page.getByText(/virou reembolso/)).toBeVisible()
  const after = (await edu.from('transactions').select('kind, category_id, needs_review').eq('id', row ?? '').single()).data
  expect(after).toEqual({ kind: 'refund', category_id: cat, needs_review: false })
})
