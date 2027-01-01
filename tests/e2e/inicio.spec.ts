import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

// Início redesenhado: linhas de caixas (3 por vez no computador, 1 por vez no celular), alertas no topo e Personalizar.
async function login(page: Page, who: 'eduardo' | 'camila' = 'eduardo') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

const today = todayInSaoPaulo()
const day = (m: string, d: number) => `${m}-${String(Math.min(d, 28)).padStart(2, '0')}`

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const cats = (await edu.from('categories').select('id, name')).data as { id: string; name: string }[]
  const cat = (n: string) => cats.find((c) => c.name === n)?.id
  const acc = await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 300000, reference_date: day(shiftMonth(monthOf(today), -4), 1), overdraft_limit_cents: 200000 }).select('id').single<{ id: string }>()
  const card = await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão Azul', last4: '1111', closing_day: 5, due_day: 12, credit_limit_cents: 300000 }).select('id').single<{ id: string }>()
  const rows = []
  for (let k = 3; k >= 0; k--) {
    const m = shiftMonth(monthOf(today), -k)
    rows.push({ kind: 'income', scope: 'personal', date: day(m, 1), amount_cents: 500000, account_id: acc.data?.id, description: 'Salário exemplo', category_id: cat('Salário') ?? null })
    rows.push({ kind: 'expense', scope: 'personal', date: day(m, 2), amount_cents: 120000 + k * 1000, account_id: acc.data?.id, description: 'Aluguel exemplo', category_id: cat('Moradia') ?? null })
    rows.push({ kind: 'expense', scope: 'personal', date: day(m, 3), amount_cents: 40000 + (k === 0 ? 30000 : 0), card_id: card.data?.id, description: 'Mercado exemplo', category_id: cat('Mercado') ?? null })
  }
  rows.push({ kind: 'expense', scope: 'household', date: today, amount_cents: 8000, account_id: acc.data?.id, description: 'Padaria exemplo', category_id: cat('Mercado') ?? null })
  expect((await edu.from('transactions').insert(rows)).error).toBeNull()
  await edu.from('bills').insert({ scope: 'personal', description: 'Internet exemplo', amount_cents: 12000, first_due: today, recurrence: 'monthly' })
  await edu.from('budgets').insert({ scope: 'personal', category_id: cat('Alimentação'), limit_cents: 60000 })
  const goal = await edu.from('goals').insert({ scope: 'personal', name: 'Viagem exemplo', target_cents: 500000 }).select('id').single<{ id: string }>()
  await edu.from('goal_contributions').insert({ goal_id: goal.data?.id, date: today, amount_cents: 100000 })
})
test.afterAll(async () => { await resetFixtures() })

test('linhas, alertas e caixas', async ({ page }, info) => {
  await login(page)
  for (const name of ['Detalhes das contas', 'Faturas dos cartões', 'Análise rápida', 'Planejamento', 'Sugestões']) {
    await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible()
  }
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toContainText('Conta corrente')
  await expect(page.getByText('+ dinheiro')).toHaveCount(0)
  await expect(page.getByRole('region', { name: /Cartão Azul/ })).toContainText('Melhor dia')
  await expect(page.getByRole('link', { name: 'Ver parcelas e faturas ›' })).toBeVisible()

  // Alertas no topo (2 no celular, 4 no computador): clicar marca como visto e sai dos novos.
  // O 4º é o aviso bom "1 entrada se repete todo mês" (o salário de exemplo, sem entrada cadastrada)
  const alertas = page.getByRole('region', { name: /Alertas · 4 novos/ })
  await expect(alertas).toBeVisible()
  if (info.project.name === 'computador-1440') await expect(alertas.getByRole('link', { name: /Vence hoje: Internet exemplo/ })).toBeVisible()
  const first = alertas.getByRole('link').first()
  const text = (await first.textContent()) ?? ''
  await first.click()
  await page.goto('./')
  await expect(page.getByRole('region', { name: /Alertas · 3 novos/ })).toBeVisible()
  await expect(page.getByRole('region', { name: /Alertas/ }).getByRole('link', { name: text.replace(' Ver ›', '').trim() })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Avisos: 3 novos' })).toBeVisible()

  // Ver detalhes abre a janela com tudo; Esc fecha
  await page.getByRole('region', { name: 'Saldo na conta' }).getByRole('button', { name: /Ver detalhes/ }).click()
  await expect(page.getByRole('dialog', { name: 'Saldo na conta' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Saldo na conta' })).toHaveCount(0)

  // Computador grande: as 3 caixas de contas lado a lado; celular: uma por vez
  const tops = await page.getByRole('region', { name: 'Detalhes das contas' }).getByRole('group', { name: /de 3:/ }).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)))
  if (info.project.name === 'computador-1440') expect(new Set(tops).size).toBe(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/inicio-${info.project.name}.png`, fullPage: true })
})

test('Paguei nos próximos 30 dias', async ({ page }) => {
  await login(page)
  const prox = page.getByRole('region', { name: 'Próximos 30 dias' })
  await prox.getByRole('button', { name: 'Paguei Internet exemplo' }).click()
  await expect(page.getByText('Internet exemplo: marcada como paga.')).toBeVisible()
  await expect(prox.getByText('Internet exemplo')).toHaveCount(0)
})

test('Personalizar: esconder e mudar a ordem das linhas', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'Personalizar o Início' }).click()
  const dlg = page.getByRole('dialog', { name: 'Personalizar o Início' })
  const sw = dlg.getByRole('switch', { name: 'Mostrar Sugestões' })
  await sw.click()
  await expect(sw).not.toBeChecked()
  await dlg.getByRole('button', { name: 'Subir Faturas dos cartões' }).click()
  await dlg.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Sugestões', exact: true })).toHaveCount(0)
  const names = await page.locator('main h2').allTextContents()
  expect(names.indexOf('Faturas dos cartões')).toBeLessThan(names.indexOf('Detalhes das contas'))
  await page.getByRole('button', { name: 'Personalizar o Início' }).click()
  await page.getByRole('dialog', { name: 'Personalizar o Início' }).getByRole('button', { name: 'Restaurar padrão' }).click()
  await page.keyboard.press('Escape')
})

test('mês passado e ocultar valores', async ({ page }, info) => {
  await login(page)
  await page.goto(`./#/?mes=${shiftMonth(monthOf(today), -1)}`)
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toContainText('No fim de')
  await expect(page.getByRole('region', { name: 'Próximos 30 dias' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Voltar para hoje' })).toBeVisible()
  if (info.project.name === 'computador-1440') {
    await page.getByRole('button', { name: /Ocultar valores/ }).click()
    await expect(page.getByRole('region', { name: 'Saldo na conta' }).getByLabel('valor oculto').first()).toBeVisible()
    await page.getByRole('button', { name: /Mostrar valores|Ocultar valores/ }).click()
  }
})

test('Camila vê o próprio Início, sem nada do Eduardo', async ({ page }) => {
  await login(page, 'camila')
  await expect(page.getByText('Cartão Azul')).toHaveCount(0)
  await expect(page.getByText('Viagem exemplo')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Quem vê o quê' })).toBeVisible()
})

test('clima: cidade escolhida em Ajustes aparece no topo (serviço simulado)', async ({ page }) => {
  await page.route('https://geocoding-api.open-meteo.com/**', (r) => r.fulfill({ json: { results: [{ name: 'Cidade Exemplo', latitude: -10, longitude: -40 }] } }))
  await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: { current: { temperature_2m: 27.2, weather_code: 1 } } }))
  await login(page)
  await page.goto('./#/ajustes')
  await page.getByLabel('Cidade do clima no Início').fill('Cidade Exemplo')
  await page.getByRole('button', { name: 'Salvar cidade' }).click()
  await page.goto('./#/ajustes?aba=aparencia')
  await page.getByRole('radio', { name: 'Grande' }).check({ force: true })
  expect(await page.evaluate(() => document.documentElement.style.fontSize)).toBe('112.5%')
  await page.goto('./')
  await expect(page.getByText('27°')).toBeVisible()
  await expect(page.getByText('Parcialmente nublado · Cidade Exemplo')).toBeVisible()
  await page.goto('./#/ajustes')
  await page.getByLabel('Cidade do clima no Início').fill('')
  await page.getByRole('button', { name: 'Salvar cidade' }).click()
  await page.goto('./#/ajustes?aba=aparencia')
  await page.getByRole('radio', { name: 'Normal' }).check({ force: true })
})
