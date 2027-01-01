import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

// Tela Planejamento redesenhada: 6 abas, Meu/Casa, ritmo do orçamento, calendário das contas. Dados fictícios.
async function login(page: Page, who: 'eduardo' | 'camila' = 'eduardo') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/plan-${name}-${test.info().project.name}.png`, fullPage: true })
}
const wide = () => test.info().project.name === 'computador-1440'
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Seções do planejamento' })

const today = todayInSaoPaulo()
const month = monthOf(today)
const plus = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const ABAS = ['economizar', 'orcamento', 'entradas', 'contas', 'parcelas', 'metas'] as const

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const cats = (await edu.from('categories').select('id, name')).data as { id: string; name: string }[]
  const cat = (n: string) => cats.find((c) => c.name === n)?.id ?? null
  const acc = await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 500000, reference_date: `${shiftMonth(month, -4)}-01` }).select('id').single<{ id: string }>()
  const card = await edu.from('cards').insert({ institution: 'Banco Fictício', nickname: 'Cartão Azul', closing_day: 5, due_day: 15, credit_limit_cents: 300000, payment_account_id: acc.data?.id }).select('id').single<{ id: string }>()
  const a = acc.data?.id
  const c = card.data?.id
  const rows = []
  for (let k = 3; k >= 1; k--) {
    const m = shiftMonth(month, -k)
    rows.push({ kind: 'income', scope: 'personal', date: `${m}-01`, amount_cents: 600000, account_id: a, description: 'Salário exemplo', category_id: cat('Salário') })
    rows.push({ kind: 'expense', scope: 'personal', date: `${m}-02`, amount_cents: 90000, account_id: a, description: 'Mercado exemplo', category_id: cat('Mercado') })
  }
  rows.push({ kind: 'income', scope: 'personal', date: `${month}-01`, amount_cents: 600000, account_id: a, description: 'Salário exemplo', category_id: cat('Salário') })
  rows.push({ kind: 'expense', scope: 'personal', date: `${month}-01`, amount_cents: 95000, account_id: a, description: 'Mercado exemplo', category_id: cat('Mercado') })
  rows.push({ kind: 'expense', scope: 'personal', date: `${month}-01`, amount_cents: 3990, card_id: c, description: 'Streaming exemplo', category_id: cat('Streaming') })
  rows.push({ kind: 'expense', scope: 'personal', date: `${month}-01`, amount_cents: 20000, card_id: c, description: 'TV exemplo', installment_number: 2, installment_total: 5 })
  const tx = await edu.from('transactions').insert(rows.map((r) => ({ account_id: null, card_id: null, needs_review: false, ...r })))
  expect(tx.error).toBeNull()
  const bud = await edu.from('budgets').insert([
    { scope: 'personal', category_id: cat('Mercado'), limit_cents: 100000 },
    { scope: 'personal', category_id: cat('Streaming'), limit_cents: 3000 },
  ])
  expect(bud.error).toBeNull()
  const bills = await edu.from('bills').insert([
    { scope: 'personal', description: 'Internet exemplo', amount_cents: 12000, estimated: false, first_due: plus(-2), recurrence: 'monthly' },
    { scope: 'personal', description: 'Luz exemplo', amount_cents: 18000, estimated: true, first_due: today, recurrence: 'monthly' },
    { scope: 'household', description: 'Aluguel exemplo', amount_cents: 150000, estimated: false, first_due: plus(3), recurrence: 'monthly' },
  ])
  expect(bills.error).toBeNull()
  await edu.from('income_plans').insert({ description: 'Salário exemplo', amount_cents: 600000, day: 1, account_id: a })
  const goal = await edu.from('goals').insert({ scope: 'personal', name: 'Viagem exemplo', target_cents: 600000 }).select('id').single<{ id: string }>()
  await edu.from('goal_contributions').insert({ goal_id: goal.data?.id, date: `${month}-01`, amount_cents: 100000 })
})

test('as 6 abas abrem pelo endereço, com a aba ativa visível', async ({ page }) => {
  await login(page)
  for (const aba of ABAS) {
    await page.goto(`./#/planejar?aba=${aba}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Planejamento' })).toBeVisible()
    const active = tabs(page).locator('[aria-current="page"]')
    await expect(active).toBeInViewport()
    await page.waitForLoadState('networkidle')
    await expect(page.getByText(/Quem vê o quê:/)).toBeVisible()
    expect(await noHorizontalScroll(page), aba).toBe(true)
    await shot(page, aba)
  }
  // Entradas e Parcelas são só pessoais: sem Meu/Casa
  await page.goto('./#/planejar?aba=parcelas')
  await expect(page.getByRole('radiogroup', { name: 'Meu ou Casa' })).toHaveCount(0)
  await page.goto('./#/planejar?aba=orcamento')
  await expect(page.getByRole('radiogroup', { name: 'Meu ou Casa' })).toBeVisible()
})

test('orçamento: cor pelo uso, marca de hoje e resumo', async ({ page }) => {
  await login(page)
  await page.goto('./#/planejar?aba=orcamento')
  await expect(page.getByText(/R\$ 989,90 de R\$ 1\.030,00 · 2 categorias com limite/)).toBeVisible()
  const mercado = page.getByRole('listitem').filter({ hasText: 'Mercado' })
  await expect(mercado.getByRole('img', { name: /Mercado: 95% do limite/ })).toBeVisible()
  await expect(mercado).toContainText('Restam R$ 50,00')
  await expect(mercado).toContainText('Perto do limite')
  const streaming = page.getByRole('listitem').filter({ hasText: 'Streaming' })
  await expect(streaming).toContainText('Passou R$ 9,90')
  const resumo = page.getByRole('region', { name: /^Orçamento de / })
  await expect(resumo.getByRole('definition').nth(3)).toHaveText('1') // Perto
  await expect(resumo.getByRole('definition').nth(4)).toHaveText('1') // Passou
})

test('contas a pagar: grupos, calendário que filtra, ✓ Paguei e Desfazer', async ({ page }) => {
  await login(page)
  await page.goto('./#/planejar?aba=contas')
  await expect(tabs(page).getByRole('button', { name: 'Contas a pagar (2)' })).toBeVisible() // atrasada + vence hoje
  await expect(page.getByRole('region', { name: /^Atrasadas · 1/ })).toContainText('Internet exemplo')
  await expect(page.getByRole('region', { name: /^Próximos 7 dias/ })).toContainText('Luz exemplo')
  // A Casa não aparece na visão Meu
  await expect(page.getByRole('main')).not.toContainText('Aluguel exemplo')

  // Calendário começa na segunda; clicar em hoje mostra só a conta de hoje
  const cal = page.getByRole('table').filter({ has: page.getByRole('columnheader') }).first()
  await expect(cal.getByRole('columnheader').first()).toContainText('S')
  await expect(cal.locator('abbr').first()).toHaveAttribute('title', 'segunda')
  await cal.getByRole('button', { name: /, hoje$/ }).click()
  await expect(page.getByText(/Mostrando só o dia/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Em aberto' }).first()).not.toContainText('Internet exemplo')
  await shot(page, 'contas-dia')
  await page.getByRole('button', { name: 'Mostrar todos os dias' }).click()
  await expect(page.getByRole('region', { name: /^Atrasadas · 1/ })).toContainText('Internet exemplo')

  await page.getByRole('button', { name: /✓ Paguei\s*: Luz exemplo/ }).click()
  await expect(page.getByText('Luz exemplo marcada como paga.')).toBeVisible()
  const pagas = page.getByRole('region', { name: /^Pagas em / })
  await expect(pagas).toContainText('Luz exemplo')
  await expect(tabs(page).getByRole('button', { name: 'Contas a pagar (1)' })).toBeVisible()
  await pagas.getByRole('button', { name: /Desfazer\s*: Luz exemplo/ }).click()
  await expect(page.getByText('Pagamento desfeito.')).toBeVisible()
  await expect(page.getByRole('region', { name: /^Pagas em / })).toHaveCount(0)

  // Casa
  await page.getByRole('radio', { name: 'Casa' }).click()
  await expect(page.getByRole('region', { name: /^Próximos 7 dias/ })).toContainText('Aluguel exemplo')
  await expect(page.getByText('Quem vê o quê: os dois veem e editam')).toBeVisible()
})

test('entradas, parcelas e metas', async ({ page }) => {
  await login(page)
  await page.goto('./#/planejar?aba=entradas')
  await expect(page.getByRole('list', { name: 'Entradas previstas' }).getByRole('listitem').filter({ hasText: 'Salário exemplo' })).toContainText('Recebida')
  await expect(page.getByText('R$ 6.000,00 de R$ 6.000,00 já entrou')).toBeVisible()

  await page.goto('./#/planejar?aba=parcelas')
  const azul = page.getByRole('region', { name: 'Cartão Azul' })
  await expect(azul).toContainText('do limite de R$ 3.000,00')
  const proximas = page.getByRole('region', { name: 'Próximas parcelas por fatura' })
  // Computador: tabela por cartão; celular: uma linha por fatura (sem cortar de lado)
  if ((page.viewportSize()?.width ?? 0) >= 1024) await expect(proximas.getByRole('row', { name: /Cartão Azul/ })).toContainText('R$ 200,00')
  else await expect(proximas.getByRole('listitem').first()).toContainText('R$ 200,00')
  await expect(page.getByRole('region', { name: 'Terminam logo' })).toContainText('Cartão Azul: acaba 1 parcela')

  await page.goto('./#/planejar?aba=metas')
  const viagem = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Viagem exemplo' }) })
  await expect(viagem).toContainText('R$ 1.000,00')
  await expect(viagem).toContainText('17%')
  await expect(page.getByText(/1 meta · R\$ 1\.000,00 juntados/)).toBeVisible()
})

test('Camila: não vê nada do planejamento pessoal do Eduardo; vê a conta da Casa', async ({ page }) => {
  await login(page, 'camila')
  for (const aba of ABAS) {
    await page.goto(`./#/planejar?aba=${aba}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Planejamento' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    const main = page.getByRole('main')
    for (const t of ['Cartão Azul', 'Corrente', 'Internet exemplo', 'Luz exemplo', 'Viagem exemplo', 'Salário exemplo', 'Mercado exemplo']) await expect(main, `${aba}: ${t}`).not.toContainText(t)
  }
  await page.goto('./#/planejar?aba=contas&de=casa')
  await expect(page.getByRole('main')).toContainText('Aluguel exemplo')
})

test('letra Maior no celular: as 6 abas sem rolar de lado', async ({ page }) => {
  test.skip(wide(), 'só no celular')
  await page.addInitScript(() => localStorage.setItem('cf-prefs', JSON.stringify({ fontScale: 'maior' })))
  await login(page)
  for (const aba of ABAS) {
    await page.goto(`./#/planejar?aba=${aba}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Planejamento' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(tabs(page).locator('[aria-current="page"]')).toBeInViewport()
    expect(await noHorizontalScroll(page), aba).toBe(true)
  }
})
