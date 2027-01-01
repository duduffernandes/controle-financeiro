import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

// Tela Análise redesenhada: Meu/Casa/Tudo, 4 abas, barras que abrem os lançamentos. Dados fictícios.
async function login(page: Page, who: 'eduardo' | 'camila' = 'eduardo') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

const today = todayInSaoPaulo()
const month = monthOf(today)
const day = (m: string, d: number) => `${m}-${String(Math.min(d, 28)).padStart(2, '0')}`
const dayNow = Math.min(Number(today.slice(8, 10)), 28)

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const cats = (await edu.from('categories').select('id, name')).data as { id: string; name: string }[]
  const cat = (n: string) => cats.find((c) => c.name === n)?.id ?? null
  const acc = await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 200000, reference_date: day(shiftMonth(month, -7), 1) }).select('id').single<{ id: string }>()
  const a = acc.data?.id
  const rows = []
  for (let k = 6; k >= 0; k--) {
    const m = shiftMonth(month, -k)
    // Tudo até o dia de hoje, para o mês atual entrar inteiro na comparação "até o mesmo dia"
    rows.push({ kind: 'income', scope: 'personal', date: day(m, 1), amount_cents: 600000, account_id: a, description: 'Salário exemplo', category_id: cat('Salário') })
    rows.push({ kind: 'expense', scope: 'personal', date: day(m, 1), amount_cents: 150000, account_id: a, description: 'Aluguel exemplo', category_id: cat('Moradia') })
    rows.push({ kind: 'expense', scope: 'personal', date: day(m, Math.min(2, dayNow)), amount_cents: k === 0 ? 115000 : 90000, account_id: a, description: 'Mercado exemplo', category_id: cat('Mercado') })
    rows.push({ kind: 'expense', scope: 'personal', date: day(m, 1), amount_cents: k === 0 ? 40000 : 70000, account_id: a, description: 'Posto exemplo', category_id: cat('Combustível') })
  }
  rows.push({ kind: 'expense', scope: 'personal', date: day(month, 1), amount_cents: 24000, account_id: a, description: 'Padaria exemplo', category_id: cat('Mercado') })
  rows.push({ kind: 'expense', scope: 'household', date: day(month, 1), amount_cents: 30000, account_id: a, description: 'Feira da casa exemplo', category_id: cat('Mercado') })
  expect((await edu.from('transactions').insert(rows)).error).toBeNull()
})
test.afterAll(async () => { await resetFixtures() })

test('visão geral: mês × média, pra onde foi, sobra, 12 meses e o que puxou', async ({ page }) => {
  await login(page)
  await page.goto('./#/analise')
  await expect(page.getByRole('heading', { level: 1, name: 'Análise' })).toBeVisible()
  const tabs = page.getByRole('navigation', { name: 'Seções da análise' })
  await expect(tabs.getByRole('button', { name: 'Visão geral' })).toHaveAttribute('aria-current', 'page')
  // Tudo = custo real (pessoais + metade da Casa): é o padrão, como o "Meu" antigo
  await expect(page.getByRole('radio', { name: 'Tudo' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('region', { name: 'Mês × média' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Pra onde foi o dinheiro' })).toBeVisible()
  const sobra = page.getByRole('region', { name: 'Sobra do mês' })
  await expect(sobra).toContainText('Entrou')
  await expect(sobra).toContainText(/guardou/)
  await expect(page.getByRole('region', { name: /por mês · últimos 4 meses/ })).toBeVisible()
  const puxou = page.getByRole('region', { name: 'O que puxou o mês' })
  // Até o dia 5 o mês é cedo demais para comparar (EARLY_DAYS)
  if (Number(today.slice(8, 10)) <= 5) await expect(puxou).toContainText('Cedo para comparar')
  else {
    await expect(puxou).toContainText('Alimentação')
    await expect(puxou).toContainText('Transporte')
  }
  expect(await noHorizontalScroll(page)).toBe(true)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/analise-geral-${test.info().project.name}.png`, fullPage: true })

  // Barra do mês abre os lançamentos daquele mês
  await page.getByRole('region', { name: /por mês · últimos 4 meses/ }).getByRole('link', { name: new RegExp(`Ver os lançamentos`) }).last().click()
  await expect(page).toHaveURL(new RegExp(`lancamentos\\?mes=${month}`))
})

test('Meu, Casa e Tudo mudam o que entra', async ({ page }) => {
  await login(page)
  await page.goto('./#/analise?aba=categorias')
  const linha = (n: string) => page.getByRole('row', { name: new RegExp(n) }).or(page.getByRole('listitem').filter({ has: page.getByRole('button', { name: new RegExp(n) }) })).first()
  await page.getByRole('radio', { name: 'Meu' }).click()
  await expect(linha('Alimentação')).toContainText('R$ 1.390,00') // 1.150 + 240, sem a Casa
  await page.getByRole('radio', { name: 'Tudo' }).click()
  await expect(linha('Alimentação')).toContainText('R$ 1.540,00') // + metade de 300 da Casa
  await page.getByRole('radio', { name: 'Casa' }).click()
  await expect(linha('Alimentação')).toContainText('R$ 300,00')
  await page.getByRole('radio', { name: 'Tudo' }).click()
})

test('por categoria: detalhe com 12 meses e onde mais gastou (janela no celular)', async ({ page }, info) => {
  await login(page)
  await page.goto('./#/analise?aba=categorias')
  await page.getByRole('button', { name: /Alimentação/ }).first().click()
  const det = info.project.name === 'celular-390' ? page.getByRole('dialog', { name: 'Alimentação' }) : page.getByRole('complementary', { name: 'Detalhe da categoria' })
  await expect(det).toBeVisible()
  await expect(det).toContainText('Onde mais gastou')
  await expect(det).toContainText('Mercado exemplo')
  await expect(det.getByRole('link', { name: /Ver os \d+ lançamentos/ })).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/analise-categorias-${info.project.name}.png`, fullPage: true })
  if (info.project.name === 'celular-390') {
    await page.keyboard.press('Escape')
    await expect(det).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Alimentação/ }).first()).toBeFocused()
  }
})

test('evolução: entradas, saídas, sobra, saldo no fim do mês e período', async ({ page }, info) => {
  await login(page)
  await page.goto('./#/analise?aba=evolucao')
  for (const n of ['Entradas por mês', 'Saídas por mês', 'Sobra por mês', 'Saldo da conta no fim de cada mês', '% guardado do que entrou']) {
    await expect(page.getByRole('region', { name: n })).toBeVisible()
  }
  // Abre no mesmo número de meses do Início (Comparar com 3 = 4 meses); 6, 12 e Tudo continuam aqui
  await expect(page.getByRole('radio', { name: '4 meses (Início)' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('region', { name: '4 meses' })).toBeVisible()
  await page.getByRole('radio', { name: '12 meses' }).click()
  const resumo = page.getByRole('region', { name: '12 meses' })
  await expect(resumo).toContainText('Entrou')
  await expect(resumo).toContainText('R$ 42.000,00') // 7 meses com salário de 6.000
  await page.getByRole('radio', { name: '6 meses' }).click()
  await expect(page).toHaveURL(/periodo=6/)
  await expect(page.getByRole('region', { name: '6 meses' })).toContainText('R$ 36.000,00')
  expect(await noHorizontalScroll(page)).toBe(true)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/analise-evolucao-${info.project.name}.png`, fullPage: true })
})

test('comparar meses: atalhos, totais e o que mais mudou', async ({ page }, info) => {
  await login(page)
  await page.goto('./#/analise?aba=comparar')
  const tabela = page.getByRole('region', { name: /×/ })
  await expect(tabela).toContainText('Alimentação')
  const resumo = page.getByRole('region', { name: 'Resumo' })
  await expect(resumo).toContainText('Gastou a mais') // mercado +250 +240 +150(Casa) − combustível 300
  await expect(resumo).toContainText('R$ 340,00')
  await expect(resumo).toContainText(/Alimentação .*Transporte/)
  await page.getByRole('button', { name: /Média \d+m/ }).click()
  await expect(page).toHaveURL(/a=media/)
  await expect(tabela).toContainText('Média')
  expect(await noHorizontalScroll(page)).toBe(true)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/analise-comparar-${info.project.name}.png`, fullPage: true })
})

test('Camila: vê a Casa, nunca as contas nem os gastos pessoais do Eduardo', async ({ page }) => {
  await login(page, 'camila')
  await page.goto('./#/analise?aba=categorias')
  await page.getByRole('radio', { name: 'Casa' }).click()
  await expect(page.getByRole('main')).toContainText('R$ 300,00') // a feira da casa, inteira
  await page.getByRole('button', { name: /Alimentação/ }).first().click()
  await expect(page.getByText('Feira da casa exemplo').first()).toBeVisible()
  await expect(page.getByText('Mercado exemplo')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.goto('./#/analise?aba=evolucao')
  await expect(page.getByText(/A evolução aparece depois/)).toBeVisible() // ela não tem conta: nada do saldo dele
  await expect(page.getByRole('main')).not.toContainText('R$ 42.000,00')
  await page.getByRole('radio', { name: 'Tudo' }).click()
})

test('letra Maior no celular: as quatro abas sem rolagem lateral', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-390', 'só no celular')
  await login(page)
  await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('cf-prefs') ?? '{}') as object; localStorage.setItem('cf-prefs', JSON.stringify({ ...p, fontScale: 'maior' })) })
  for (const aba of ['', '?aba=categorias', '?aba=evolucao', '?aba=comparar']) {
    await page.goto(`./#/analise${aba}`)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Análise' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(await noHorizontalScroll(page), aba).toBe(true)
  }
})
