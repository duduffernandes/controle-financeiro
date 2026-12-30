import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

async function login(page: Page, who: 'eduardo' | 'camila' = 'eduardo') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

test.describe.configure({ mode: 'serial' })

test('categorias em grupos', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' })
  await login(page)
  await page.goto('./#/ajustes')
  const sec = page.getByRole('region', { name: 'Categorias' })
  const alim = sec.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Alimentação' }) })
  await alim.getByRole('button', { name: 'Adicionar subcategoria em Alimentação' }).click()
  await alim.getByLabel('Nome da subcategoria').fill('Feira')
  await alim.getByRole('button', { name: 'Adicionar', exact: true }).click()
  await expect(alim.getByRole('textbox', { name: 'Nome de Feira' })).toBeVisible()

  // Cor do grupo Outros
  const outros = sec.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Outros' }) })
  await outros.getByRole('button', { name: 'Editar grupo Outros' }).click()
  await outros.getByRole('radio', { name: 'Cor: verde-água' }).check()
  await outros.getByRole('button', { name: 'Salvar' }).click()
  await expect(outros.locator('[data-color="teal"]').first()).toBeVisible()

  // Arquivar a Feira: some da escolha no lançamento
  await alim.getByRole('button', { name: 'Arquivar Feira' }).click()
  await expect(alim.getByRole('textbox', { name: 'Nome de Feira' })).toHaveCount(0)
  await page.goto('./#/novo')
  await page.getByRole('button', { name: 'Alimentação', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Mercado', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Feira', exact: true })).toHaveCount(0)
})

test('início personalizável por login', async ({ page }) => {
  await resetFixtures()
  await login(page)
  const resumo = page.getByRole('region', { name: /^Fluxo de/ })
  await expect(resumo).toBeVisible()
  await page.getByRole('button', { name: 'Personalizar o Início' }).click()
  const dlg = page.getByRole('dialog', { name: 'Personalizar o Início' })
  await expect(dlg.getByRole('checkbox', { name: 'Quem vê o quê' })).toHaveCount(0)
  // Agrupado por painel
  await expect(dlg.getByRole('group', { name: 'Painel 1: saldo e fluxo' }).getByRole('checkbox')).toHaveCount(3)
  await expect(dlg.getByRole('group', { name: 'Painel 2: análise rápida' }).getByRole('checkbox')).toHaveCount(4)
  const sw = dlg.getByRole('group', { name: 'Painel 1: saldo e fluxo' }).getByRole('checkbox', { name: 'Fluxo do mês' })
  await expect(sw).toBeChecked()
  await sw.click()
  await expect(sw).not.toBeChecked()
  await dlg.getByRole('button', { name: 'Pronto' }).click()
  await expect(resumo).toHaveCount(0)
  // "Quem vê o quê" nunca some
  await expect(page.getByRole('region', { name: 'Quem vê o quê' })).toBeVisible()

  // Continua escondido depois de recarregar (está no banco, não no aparelho)
  await page.reload()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Quem vê o quê' })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Fluxo de/ })).toHaveCount(0)

  // A escolha é do login: a Camila continua vendo
  await page.goto('./#/ajustes')
  await page.getByRole('button', { name: 'Sair deste aparelho' }).click()
  await expect(page.getByLabel('E-mail')).toBeVisible()
  await login(page, 'camila')
  await expect(page.getByRole('region', { name: /^Fluxo de/ })).toBeVisible()

  // Restaurar padrão
  await page.goto('./#/ajustes')
  await page.getByRole('button', { name: 'Sair deste aparelho' }).click()
  await expect(page.getByLabel('E-mail')).toBeVisible()
  await login(page)
  await page.getByRole('button', { name: 'Personalizar o Início' }).click()
  await page.getByRole('button', { name: 'Restaurar padrão' }).click()
  await page.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.getByRole('region', { name: /^Fluxo de/ })).toBeVisible()
})

test('início Céu: gráficos que abrem o grupo, próximos 30 dias e valores ocultos', async ({ page }) => {
  await resetFixtures()
  const e = await signIn('eduardo')
  const cats = (await e.from('categories').select('id, name, parent_id')).data as { id: string; name: string; parent_id: string | null }[]
  const id = (n: string) => cats.find((c) => c.name === n && c.parent_id !== null)?.id
  const today = todayInSaoPaulo()
  const prev = `${shiftMonth(monthOf(today), -1)}-01`
  const in2 = new Date(Date.parse(`${today}T12:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10)
  const acc = (await e.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 500000, reference_date: '2020-01-01' }).select('id').single<{ id: string }>()).data
  const r = await e.from('transactions').insert([
    { kind: 'expense', date: today, amount_cents: 30000, description: 'Mercado do bairro', account_id: acc?.id, category_id: id('Mercado') },
    { kind: 'expense', date: today, amount_cents: 12000, description: 'Jantar', account_id: acc?.id, category_id: id('Restaurantes') },
    { kind: 'expense', date: today, amount_cents: 8000, description: 'Posto', account_id: acc?.id, category_id: id('Combustível') },
    { kind: 'expense', date: prev, amount_cents: 20000, description: 'Mercado antigo', account_id: acc?.id, category_id: id('Mercado') },
    { kind: 'expense', date: prev, amount_cents: 15000, description: 'Jantar antigo', account_id: acc?.id, category_id: id('Restaurantes') },
  ])
  if (r.error) throw r.error
  const b = await e.from('bills').insert({ scope: 'personal', description: 'Aluguel', amount_cents: 150000, first_due: in2, recurrence: 'monthly' })
  if (b.error) throw b.error

  await login(page)
  // Resumo no Início; os gráficos que abrem o grupo ficam na tela Análise
  await expect(page.getByRole('region', { name: 'Categorias contra a média' })).toContainText('Alimentação')
  await page.goto('./#/analise')
  const cat = page.getByRole('region', { name: 'Categorias contra a média' })
  await expect(cat.getByText('Alimentação')).toBeVisible()
  await cat.getByRole('button', { name: 'Abrir Alimentação' }).click()
  await expect(cat.getByText('Mercado', { exact: true })).toBeVisible()
  await expect(cat.getByText('Restaurantes', { exact: true })).toBeVisible()
  await cat.getByRole('button', { name: 'Todos os grupos' }).click()
  await expect(cat.getByRole('button', { name: 'Abrir Transporte' })).toBeVisible()

  const rosca = page.getByRole('region', { name: 'Pra onde foi o dinheiro' })
  await rosca.getByRole('button', { name: 'Abrir Alimentação' }).click()
  await expect(rosca.getByText('Mercado', { exact: true })).toBeVisible()
  await rosca.getByRole('button', { name: 'Todos os grupos' }).click()
  await expect(rosca.getByRole('button', { name: 'Abrir Transporte' })).toBeVisible()

  await expect(page.getByRole('region', { name: /^Previsto para/ })).toBeVisible()
  await page.goto('./#/')
  const dias = page.getByRole('region', { name: 'Próximos 30 dias' })
  const aluguel = dias.getByRole('listitem').filter({ hasText: 'Aluguel' })
  await expect(aluguel).toBeVisible()
  await expect(aluguel.locator('[data-kind="risk"]')).toBeVisible()

  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toContainText('Previsto p/')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  // Ocultar valores: nenhum valor em reais no Início
  await page.getByRole('button', { name: 'Ocultar valores' }).first().click()
  await expect(page.locator('main')).not.toContainText(/R\$\s?\d/)
})

test('sino de avisos: conta atrasada e lançamento a revisar', async ({ page }) => {
  await resetFixtures()
  const e = await signIn('eduardo')
  const today = todayInSaoPaulo()
  const ago5 = new Date(Date.parse(`${today}T12:00:00Z`) - 5 * 86_400_000).toISOString().slice(0, 10)
  const acc = (await e.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2020-01-01' }).select('id').single<{ id: string }>()).data
  const t = await e.from('transactions').insert({ kind: 'expense', date: today, amount_cents: 1500, description: 'Loja desconhecida', account_id: acc?.id, needs_review: true })
  if (t.error) throw t.error
  const b = await e.from('bills').insert({ scope: 'personal', description: 'Condomínio', amount_cents: 70000, first_due: ago5, recurrence: 'none' })
  if (b.error) throw b.error

  await login(page)
  const sino = page.getByRole('button', { name: 'Avisos: 2' })
  await expect(sino).toBeVisible()
  await sino.click()
  const dialog = page.getByRole('dialog', { name: 'Avisos' })
  await expect(dialog.getByRole('link', { name: 'Conta atrasada: Condomínio' })).toBeVisible()
  await dialog.getByRole('link', { name: '1 lançamento a revisar' }).click()
  await expect(page).toHaveURL(/lancamentos\?revisar=1/)
  await expect(page.getByText('Loja desconhecida')).toBeVisible()
})

test('lançamentos: resumo do mês, aba Categorias e dias com cabeçalho', async ({ page }) => {
  await resetFixtures()
  const e = await signIn('eduardo')
  const cats = (await e.from('categories').select('id, name, parent_id')).data as { id: string; name: string; parent_id: string | null }[]
  const id = (n: string) => cats.find((c) => c.name === n)?.id
  const today = todayInSaoPaulo()
  const acc = (await e.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2020-01-01' }).select('id').single<{ id: string }>()).data
  const r = await e.from('transactions').insert([
    { kind: 'income', date: today, amount_cents: 500000, description: 'Salário', account_id: acc?.id, category_id: id('Salário') },
    { kind: 'expense', date: today, amount_cents: 30000, description: 'Mercado do bairro', account_id: acc?.id, category_id: id('Mercado') },
    { kind: 'expense', date: today, amount_cents: 12000, description: 'Jantar', account_id: acc?.id, category_id: id('Restaurantes') },
  ])
  if (r.error) throw r.error
  const bu = await e.from('budgets').insert({ scope: 'personal', category_id: id('Alimentação'), limit_cents: 80000 })
  if (bu.error) throw bu.error

  await login(page)
  await page.goto('./#/lancamentos')
  const resumo = page.getByRole('region', { name: 'Resumo do mês' })
  await expect(resumo).toContainText('Entradas')
  await expect(resumo).toContainText('R$ 5.000,00')
  await expect(resumo).toContainText('Saídas')
  await expect(resumo).toContainText('R$ 420,00')
  await expect(resumo).toContainText('Resultado')
  await expect(resumo).toContainText('R$ 4.580,00')
  await expect(page.getByRole('heading', { name: /^HOJE, / })).toBeVisible()

  await page.getByRole('radiogroup', { name: 'Ver lançamentos como' }).getByRole('radio', { name: 'Categorias' }).click()
  await expect(page).toHaveURL(/aba=categorias/)
  const grupo = page.getByRole('button', { name: /Abrir Alimentação/ })
  await expect(grupo).toContainText('R$ 420,00')
  await expect(grupo).toContainText('de R$ 800,00')
  await grupo.click()
  await expect(page.getByText('Mercado', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Ver lançamentos de Alimentação' }).click()
  await expect(page.getByText('Jantar')).toBeVisible()
  await expect(page.getByText('Mercado do bairro')).toBeVisible()
  await expect(page.getByText('Salário', { exact: true })).toHaveCount(0)
})

test('saldo e saldo previsto resumidos, com botão para ver os detalhes', async ({ page }) => {
  await resetFixtures()
  const e = await signIn('eduardo')
  const today = todayInSaoPaulo()
  const prev = `${shiftMonth(monthOf(today), -1)}-05`
  const acc = (await e.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2020-01-01' }).select('id').single<{ id: string }>()).data
  const r = await e.from('transactions').insert([
    { kind: 'income', date: prev, amount_cents: 300000, description: 'Salário', account_id: acc?.id },
    { kind: 'expense', date: today, amount_cents: 5000, description: 'Padaria', account_id: acc?.id },
  ])
  if (r.error) throw r.error

  await login(page)
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toContainText('R$ 3.950,00')
  await page.goto('./#/analise')
  const saldo = page.getByRole('region', { name: 'Saldo na conta' })
  await expect(saldo).toContainText('R$ 3.950,00')
  await expect(saldo).toContainText('livres depois de pagar as faturas')
  const abrir = saldo.getByRole('button', { name: /detalhes do saldo$/ })
  await expect(abrir).toHaveAttribute('aria-expanded', 'false')
  await expect(saldo.getByRole('button', { name: /Ver em tabela/ })).toHaveCount(0)
  await abrir.click()
  await expect(abrir).toHaveAttribute('aria-expanded', 'true')
  await expect(saldo.getByRole('button', { name: /Ver em tabela/ })).toBeVisible()
  await expect(saldo).toContainText('Média do saldo')

  const previsto = page.getByRole('region', { name: /^Previsto para/ })
  await expect(previsto.getByText('Receita que ainda costuma entrar')).toHaveCount(0)
  await previsto.getByRole('button', { name: 'Ver detalhes do saldo previsto' }).click()
  await expect(previsto.getByText('Receita que ainda costuma entrar')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
