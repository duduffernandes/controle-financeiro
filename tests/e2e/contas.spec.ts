import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

// Tela Contas e cartões redesenhada: Contas (Conferir saldo, aviso de 10 dias), Cartões (Conferir fatura, editar) e Arquivados. Dados fictícios.
async function login(page: Page, who: 'eduardo' | 'camila' = 'eduardo') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/contas-${name}-${test.info().project.name}.png`, fullPage: true })
}
const wide = () => test.info().project.name === 'computador-1440'
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Seções de contas e cartões' })

const today = todayInSaoPaulo()
const month = monthOf(today)
const daysAgo = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString()
let txCount = 0

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco exemplo', nickname: 'Conta principal', type: 'checking', reference_balance_cents: 100000, reference_date: `${shiftMonth(month, -3)}-01`, overdraft_limit_cents: 200000 }).select('id').single<{ id: string }>()
  await edu.from('accounts').insert({ institution: 'Banco exemplo 2', nickname: 'Poupança exemplo', type: 'savings', reference_balance_cents: 500000, reference_date: `${shiftMonth(month, -3)}-01` })
  const card = await edu.from('cards').insert({ institution: 'Banco exemplo', nickname: 'Cartão Azul', last4: '1111', closing_day: 5, due_day: 15, credit_limit_cents: 300000, payment_account_id: acc.data?.id }).select('id').single<{ id: string }>()
  await edu.from('cards').insert({ institution: 'Banco exemplo 3', nickname: 'Cartão antigo', last4: '4444', closing_day: 10, due_day: 20, archived: true })
  const rows = [1, 2].map((k) => ({ kind: 'expense', scope: 'personal', date: `${shiftMonth(month, -k)}-10`, amount_cents: 10000, description: 'Gasto exemplo', account_id: acc.data?.id, card_id: null, needs_review: false }))
  rows.push({ kind: 'expense', scope: 'personal', date: today, amount_cents: 15000, description: 'Compra exemplo', account_id: null, card_id: card.data?.id ?? null, needs_review: false } as never)
  const tx = await edu.from('transactions').insert(rows)
  expect(tx.error).toBeNull()
  // Último extrato há 15 dias: aparece o aviso
  const b = await edu.from('import_batches').insert({ account_id: acc.data?.id, format: 'ofx', bank: 'Banco exemplo', row_count: 2, new_count: 2, created_at: daysAgo(15) })
  expect(b.error).toBeNull()
  txCount = (await edu.from('transactions').select('id', { count: 'exact', head: true })).count ?? 0
})

test('Contas: saldo, aviso de 10 dias e Conferir saldo (só confere, não cria lançamento)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/contas')
  await expect(page.getByRole('heading', { level: 1, name: 'Contas e cartões' })).toBeVisible()
  // 1.000,00 − 100,00 − 100,00 = 800,00 na conta; + 5.000,00 da poupança
  await expect(page.getByText('Saldo total R$ 5.800,00 · 2 contas ativas')).toBeVisible()
  await expect(tabs(page).getByRole('button', { name: 'Cartões · 1' })).toBeVisible()
  const conta = page.getByRole('region', { name: 'Conta principal', exact: true })
  await expect(conta).toContainText('R$ 800,00')
  await expect(conta).toContainText('15 dias sem extrato')
  await expect(conta).toContainText('~1 lanç.')
  await expect(page.getByRole('region', { name: 'Poupança exemplo', exact: true })).not.toContainText('sem extrato')
  if (wide()) {
    await expect(page.getByRole('region', { name: 'Saldo no fim do mês · Conta principal' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Últimas importações' })).toContainText('2 novos')
  }
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'contas')

  // Conferir saldo: ao lado no computador; numa janela no celular
  if (!wide()) await conta.getByRole('button', { name: /Conferir saldo/ }).click()
  const box = wide() ? page.getByRole('region', { name: 'Conferir saldo · Conta principal' }) : page.getByRole('dialog', { name: 'Conferir saldo · Conta principal' })
  await box.getByLabel('Saldo no banco').fill('800,00')
  await box.getByRole('button', { name: 'Conferir' }).click()
  await expect(box).toContainText('Bateu com o banco.')
  await box.getByLabel('Saldo no banco').fill('780,00')
  await box.getByRole('button', { name: 'Conferir' }).click()
  await expect(box).toContainText('O banco mostra R$ 20,00 a menos que o app')
  await expect(box.getByRole('link', { name: 'Importar arquivo ›' })).toBeVisible()
  await shot(page, 'conferir')
  // Nada foi gravado
  const edu = await signIn('eduardo')
  expect((await edu.from('transactions').select('id', { count: 'exact', head: true })).count).toBe(txCount)
})

test('Cartões: fatura aberta, limite, Conferir fatura e editar (só os 4 últimos dígitos)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/contas?aba=cartoes')
  await expect(page.getByText('R$ 150,00 em faturas abertas · 1 cartão')).toBeVisible()
  const card = page.getByRole('region', { name: /^Cartão Azul/ })
  await expect(card).toContainText('R$ 150,00')
  await expect(card).toContainText('5% do limite de R$ 3.000,00')
  await expect(card).toContainText('Melhor dia')
  await card.getByRole('button', { name: /Conferir fatura/ }).click()
  const box = wide() ? page.getByRole('region', { name: 'Conferir fatura · Cartão Azul' }) : page.getByRole('dialog', { name: 'Conferir fatura · Cartão Azul' })
  await box.getByLabel('Fatura aberta no banco').fill('150,00')
  await box.getByRole('button', { name: 'Conferir' }).click()
  await expect(box).toContainText('Bateu com o banco.')
  if (!wide()) await page.keyboard.press('Escape')
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'cartoes')

  await card.getByRole('button', { name: 'Editar Cartão Azul' }).click()
  const edit = page.getByRole('dialog', { name: 'Editar cartão' })
  await expect(edit.getByLabel('4 últimos dígitos (opcional)')).toHaveValue('1111')
  await expect(edit).toContainText('Nunca o número completo nem o CVV')
  await shot(page, 'editar')
  await edit.getByRole('button', { name: 'Arquivar este cartão' }).click()
  await expect(page.getByText('Cartão Azul arquivado.')).toBeVisible()
  await expect(tabs(page).getByRole('button', { name: 'Arquivados · 2' })).toBeVisible()
})

test('Arquivados: lista e Reativar', async ({ page }) => {
  await login(page)
  await page.goto('./#/contas?aba=arquivados')
  const lista = page.getByRole('region', { name: 'Itens arquivados' })
  await expect(lista).toContainText('Cartão antigo •••4444')
  await expect(lista).toContainText('Cartão Azul •••1111')
  await lista.getByRole('button', { name: 'Reativar Cartão Azul •••1111' }).click()
  await expect(page.getByText('Cartão Azul •••1111 voltou para a lista.')).toBeVisible()
  await expect(tabs(page).getByRole('button', { name: 'Cartões · 1' })).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'arquivados')
})

test('Camila não vê as contas do Eduardo', async ({ page }) => {
  await login(page, 'camila')
  await page.goto('./#/contas')
  await expect(page.getByText('Nenhuma conta cadastrada.')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Conta principal')
  await page.goto('./#/contas?aba=cartoes')
  await expect(page.locator('body')).not.toContainText('Cartão Azul')
  await expect(page.getByText('Quem vê o quê:')).toBeVisible()
})

test('letra Maior no celular: Contas e cartões sem rolagem lateral', async ({ page }) => {
  test.skip(wide(), 'só no celular')
  await page.addInitScript(() => localStorage.setItem('cf-prefs', JSON.stringify({ fontScale: 'maior' })))
  await login(page)
  for (const aba of ['', '?aba=cartoes', '?aba=arquivados']) {
    await page.goto(`./#/contas${aba}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Contas e cartões' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(await noHorizontalScroll(page), aba).toBe(true)
  }
})
