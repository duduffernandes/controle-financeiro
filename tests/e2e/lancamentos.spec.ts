import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

// Tela Lançamentos redesenhada: Transações, Categorias, A revisar e Recorrentes. Dados fictícios.
async function login(page: Page, who: 'eduardo' | 'camila' = 'eduardo') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/lanc-${name}-${test.info().project.name}.png`, fullPage: true })
}
const wide = () => test.info().project.name === 'computador-1440'

const today = todayInSaoPaulo()
const month = monthOf(today)
const dayNow = Math.min(Number(today.slice(8, 10)), 28)
const day = (m: string, d: number) => `${m}-${String(Math.min(d, 28, m === month ? dayNow : 28)).padStart(2, '0')}`

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const cats = (await edu.from('categories').select('id, name')).data as { id: string; name: string }[]
  const cat = (n: string) => cats.find((c) => c.name === n)?.id ?? null
  const acc = await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 500000, reference_date: day(shiftMonth(month, -5), 1) }).select('id').single<{ id: string }>()
  const card = await edu.from('cards').insert({ institution: 'Banco Fictício', nickname: 'Cartão Azul', closing_day: 5, due_day: 15, payment_account_id: acc.data?.id }).select('id').single<{ id: string }>()
  const a = acc.data?.id
  const c = card.data?.id
  const rows = []
  for (let k = 4; k >= 0; k--) {
    const m = shiftMonth(month, -k)
    rows.push({ kind: 'income', scope: 'personal', date: day(m, 1), amount_cents: 600000, account_id: a, description: 'Salário exemplo', category_id: cat('Salário') })
    rows.push({ kind: 'expense', scope: 'personal', date: day(m, 1), amount_cents: 90000, account_id: a, description: 'Mercado exemplo', category_id: cat('Mercado') })
    rows.push({ kind: 'expense', scope: 'personal', date: day(m, 1), amount_cents: 3990, card_id: c, description: 'Streaming exemplo', category_id: cat('Streaming') })
    if (k <= 2) rows.push({ kind: 'expense', scope: 'personal', date: day(m, 1), amount_cents: k === 0 ? 2490 : 2190, card_id: c, description: 'Musica exemplo', category_id: cat('Streaming') })
    if (k >= 2) rows.push({ kind: 'expense', scope: 'personal', date: day(m, 1), amount_cents: 1090, card_id: c, description: 'Clube exemplo', category_id: cat('Streaming') })
    if (k <= 2) rows.push({ kind: 'expense', scope: 'household', date: day(m, 1), amount_cents: [18000, 17200, 16500][k] ?? 0, account_id: a, description: 'Luz exemplo', category_id: cat('Energia') })
  }
  // Comprado em 28 do mês passado, depois do fechamento (dia 5): entra na fatura que vence neste mês
  rows.push({ kind: 'expense', scope: 'personal', date: day(shiftMonth(month, -1), 28), amount_cents: 5000, card_id: c, description: 'Livro exemplo', category_id: cat('Livros') })
  rows.push({ kind: 'expense', scope: 'household', date: day(month, 1), amount_cents: 14250, account_id: a, description: 'Feira da casa exemplo', category_id: cat('Mercado') })
  rows.push({ kind: 'expense', scope: 'personal', date: day(month, 1), amount_cents: 8900, card_id: c, description: 'Loja exemplo', category_id: null, needs_review: true })
  rows.push({ kind: 'expense', scope: 'personal', date: day(month, 1), amount_cents: 8900, card_id: c, description: 'Loja exemplo', category_id: null, needs_review: true })
  const ins = await edu.from('transactions').insert(rows.map((r) => ({ account_id: null, card_id: null, needs_review: false, ...r })))
  expect(ins.error?.message ?? null).toBeNull()
})
test.afterAll(async () => { await resetFixtures() })

test('transações: lista por dia, resumo e o lançamento abre numa janela', async ({ page }) => {
  await login(page)
  await page.goto('./#/lancamentos')
  await expect(page.getByRole('heading', { level: 1, name: 'Lançamentos' })).toBeVisible()
  const tabs = page.getByRole('navigation', { name: 'Seções dos lançamentos' })
  await expect(tabs.getByRole('button', { name: 'Transações' })).toHaveAttribute('aria-current', 'page')
  await expect(tabs.getByRole('button', { name: 'A revisar (2)' })).toBeVisible()
  const resumo = page.getByRole('region', { name: /^Resumo de/ })
  await expect(resumo).toContainText('R$ 6.000,00')
  await expect(page.getByText(/Total do dia/).first()).toBeAttached()
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'transacoes')

  const link = page.getByRole('link', { name: /Feira da casa exemplo/ })
  await link.click()
  const dlg = page.getByRole('dialog', { name: 'Feira da casa exemplo' })
  await expect(dlg).toBeVisible()
  await expect(dlg.getByRole('textbox', { name: /^Valor/ })).toHaveValue('142,50')
  await expect(dlg.getByLabel('Descrição')).toHaveValue('Feira da casa exemplo')
  await shot(page, 'janela')
  await page.keyboard.press('Escape')
  await expect(dlg).toBeHidden()
  // O foco volta para o lançamento que abriu a janela
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent ?? '')).toContain('Feira da casa exemplo')
})

test('filtros: Casa mostra só os da casa; o filtro aparece e sai', async ({ page }) => {
  await login(page)
  await page.goto('./#/lancamentos')
  if (!wide()) {
    await page.getByRole('button', { name: /^Filtros/ }).click()
    const dlg = page.getByRole('dialog', { name: 'Filtros' })
    await dlg.getByLabel('Pessoal ou Casa').selectOption('household')
    await shot(page, 'filtros')
    await dlg.getByRole('button', { name: /^Ver \d+ lançamento/ }).click()
    await expect(page.getByRole('button', { name: 'Tirar o filtro Casa' })).toBeVisible()
  } else {
    await page.getByRole('complementary', { name: 'Filtros, resumo e ações' }).getByLabel('Pessoal ou Casa').selectOption('household')
  }
  await expect(page.getByRole('link', { name: /Feira da casa exemplo/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Mercado exemplo/ })).toHaveCount(0)
  if (!wide()) {
    await page.getByRole('button', { name: 'Tirar o filtro Casa' }).click()
    await expect(page.getByRole('link', { name: /Mercado exemplo/ })).toBeVisible()
  }
})

test('selecionar vários: barra com quantos e quanto, Marcar Casa', async ({ page }) => {
  await login(page)
  await page.goto('./#/lancamentos')
  if (wide()) {
    await page.getByRole('checkbox', { name: 'Selecionar Mercado exemplo' }).check()
  } else {
    // Segurar o dedo 500 ms começa a seleção com o lançamento
    const row = page.getByRole('link', { name: /Mercado exemplo/ })
    await row.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
    await page.waitForTimeout(650)
    await row.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 })
    await expect(page.getByRole('checkbox', { name: 'Selecionar Mercado exemplo' })).toBeChecked()
  }
  await page.getByRole('checkbox', { name: 'Selecionar Salário exemplo' }).check()
  const bar = page.getByRole('region', { name: 'Ações dos selecionados' })
  await expect(bar).toContainText('2 selecionados')
  await expect(bar).toContainText('R$ 5.100,00')
  await shot(page, 'selecao')
  await bar.getByRole('button', { name: 'Marcar Casa' }).click()
  await expect(page.getByText('Marcados como Casa (1).')).toBeVisible()
  // Desfaz para os próximos testes
  await page.getByRole('checkbox', { name: 'Selecionar Mercado exemplo' }).check()
  await page.getByRole('region', { name: 'Ações dos selecionados' }).getByRole('button', { name: 'Marcar Pessoal' }).click()
  await expect(page.getByText('Marcados como Pessoal (1).')).toBeVisible()
})

test('categorias: cartão por grupo com a barra contra a média', async ({ page }) => {
  await login(page)
  await page.goto('./#/lancamentos?aba=categorias')
  const ali = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Alimentação' }) })
  await expect(ali).toContainText('R$ 1.042,50') // 900 + 142,50 da Casa (tudo dele)
  await expect(ali).toContainText('Novo máximo') // passou os R$ 900,00 de todo mês
  await expect(page.getByRole('region', { name: 'Pra onde foi o dinheiro' })).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'categorias')
  await ali.getByRole('link', { name: /Ver lançamentos de Alimentação/ }).click()
  await expect(page).toHaveURL(/categoria=/)
  await expect(page.getByRole('link', { name: /Mercado exemplo/ })).toBeVisible()
})

test('categorias em Cartões contam pela fatura (soma bate com o total da fatura)', async ({ page }) => {
  await login(page)
  await page.goto(`./#/lancamentos?aba=categorias&origem=cartoes&fatura=${month}`)
  const edu = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Educação' }) })
  await expect(edu).toContainText('R$ 50,00') // comprado no mês passado, mas está nesta fatura
  // Streaming 39,90 + Musica 24,90 + Livro 50,00 + 2 × Loja 89,00 = 292,80 (= a fatura)
  await expect(page.getByRole('region', { name: 'Pra onde foi o dinheiro' })).toContainText('R$ 292,80')
  await expect(page.getByText(/Contando pela fatura que vence em/)).toBeVisible()
  await shot(page, 'categorias-fatura')
})

test('a revisar: agrupado por loja, escolher a categoria e salvar', async ({ page }) => {
  await login(page)
  await page.goto('./#/lancamentos?aba=revisar')
  const grupo = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Loja exemplo' }) })
  await expect(grupo).toContainText('2 lançamentos')
  await grupo.getByRole('combobox', { name: /Outra categoria/ }).selectOption({ label: 'Compras › Presentes' })
  await shot(page, 'revisar')
  await grupo.getByRole('checkbox', { name: 'Lembrar para as próximas compras aqui' }).uncheck()
  await page.getByRole('button', { name: /^Salvar os 2$/ }).click()
  await expect(page.getByText('2 lançamentos revisados.')).toBeVisible()
  await expect(page.getByText('Nada a revisar. Tudo tem categoria.')).toBeVisible()
})

test('a revisar: ver os valores, tirar um do lote e marcar como pagamento de fatura', async ({ page }) => {
  const edu = await signIn('eduardo')
  const acc = (await edu.from('accounts').select('id').eq('nickname', 'Corrente').single<{ id: string }>()).data?.id
  const card = (await edu.from('cards').update({ last4: '4321' }).eq('nickname', 'Cartão Azul').select('id').single<{ id: string }>()).data?.id
  const base = { kind: 'expense', scope: 'personal', account_id: acc, category_id: null, needs_review: true, description: 'PAGTO CARTAO EXEMPLO 0000-4321' }
  await edu.from('transactions').insert([
    { ...base, date: day(month, 2), amount_cents: 120000 },
    { ...base, date: day(shiftMonth(month, -1), 2), amount_cents: 110000 },
    { ...base, date: day(shiftMonth(month, -2), 2), amount_cents: 15000 },
  ])
  await login(page)
  await page.goto('./#/lancamentos?aba=revisar')
  const grupo = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'PAGTO CARTAO EXEMPLO 0000-4321' }) })
  await grupo.getByRole('button', { name: /3 lançamentos.*Ver os 3/ }).click()
  const lista = grupo.getByRole('list', { name: /Lançamentos de PAGTO/ })
  await expect(lista.getByRole('listitem')).toHaveCount(3)
  await expect(grupo).toContainText('Menor R$ 150,00 · Maior R$ 1.200,00 · Média R$ 816,67')
  // O de R$ 150 não é pagamento: sai do lote e fica no A revisar
  await lista.getByRole('listitem').filter({ hasText: '150,00' }).getByRole('checkbox').uncheck()
  await grupo.getByRole('button', { name: 'Isto é pagamento de fatura' }).click()
  await expect(grupo.getByLabel('Fatura de qual cartão?')).toHaveValue(card ?? '')
  await shot(page, 'revisar-detalhe')
  await grupo.getByRole('button', { name: 'Confirmar (2)' }).click()
  await expect(page.getByText('2 lançamentos viraram pagamento de fatura.')).toBeVisible()
  const rows = (await edu.from('transactions').select('kind, card_id, needs_review, amount_cents').eq('description', 'PAGTO CARTAO EXEMPLO 0000-4321').order('amount_cents')).data
  expect(rows).toEqual([
    { kind: 'expense', card_id: null, needs_review: true, amount_cents: 15000 },
    { kind: 'card_payment', card_id: card, needs_review: false, amount_cents: 110000 },
    { kind: 'card_payment', card_id: card, needs_review: false, amount_cents: 120000 },
  ])
  // A regra lembra o tipo para as próximas importações
  const rule = (await edu.from('category_rules').select('kind').eq('pattern', 'pagto cartao exemplo').single<{ kind: string }>()).data
  expect(rule?.kind).toBe('card_payment')
  await expect(grupo).toContainText('1 lançamento')
  expect(await noHorizontalScroll(page)).toBe(true)
  await edu.from('transactions').delete().eq('description', 'PAGTO CARTAO EXEMPLO 0000-4321')
})

test('recorrentes: selos, totais e ações', async ({ page }) => {
  await login(page)
  await page.goto('./#/lancamentos?aba=recorrentes')
  const servicos = page.getByRole('region', { name: /^Assinaturas e serviços/ })
  await expect(servicos).toContainText('Streaming exemplo')
  await expect(servicos.getByRole('listitem').filter({ hasText: 'Musica exemplo' })).toContainText('Aumentou 14%')
  await expect(servicos.getByRole('listitem').filter({ hasText: 'Clube exemplo' })).toContainText('Parou?')
  const casa = page.getByRole('region', { name: /^Contas da casa/ })
  await expect(casa.getByRole('listitem').filter({ hasText: 'Luz exemplo' })).toContainText('Valor varia')
  await expect(page.getByRole('region', { name: 'Pede atenção' })).toContainText('Musica exemplo aumentou 14%')
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'recorrentes')

  // Não é recorrente: só some da lista
  await page.getByRole('button', { name: 'Não é recorrente: Musica exemplo' }).click()
  await expect(servicos).not.toContainText('Musica exemplo')
  // Virar conta fixa: abre o formulário já preenchido; ao salvar, ganha o selo
  await page.getByRole('button', { name: 'Virar conta fixa: Streaming exemplo' }).click()
  const dlg = page.getByRole('dialog', { name: 'Virar conta fixa' })
  await expect(dlg.getByLabel('Nome')).toHaveValue('Streaming exemplo')
  await expect(dlg.getByLabel('Valor', { exact: true })).toHaveValue('39,90')
  await dlg.getByRole('button', { name: 'Salvar' }).click()
  await expect(servicos.getByRole('listitem').filter({ hasText: 'Streaming exemplo' })).toContainText('conta fixa')
  await expect(page.getByRole('link', { name: 'Ver a conta fixa Streaming exemplo' })).toBeVisible()
})

test('Camila: não vê nada dos lançamentos, cartões nem recorrentes do Eduardo', async ({ page }) => {
  await login(page, 'camila')
  for (const aba of ['', '?aba=categorias', '?aba=revisar', '?aba=recorrentes']) {
    await page.goto(`./#/lancamentos${aba}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Lançamentos' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    const main = page.getByRole('main')
    for (const t of ['Streaming exemplo', 'Cartão Azul', 'Salário exemplo', 'Mercado exemplo', 'Corrente']) await expect(main).not.toContainText(t)
  }
})

test('letra Maior no celular: as 4 abas sem rolar de lado', async ({ page }) => {
  test.skip(wide(), 'só no celular')
  await page.addInitScript(() => localStorage.setItem('cf-prefs', JSON.stringify({ fontScale: 'maior' })))
  await login(page)
  for (const aba of ['', '?aba=categorias', '?aba=revisar', '?aba=recorrentes']) {
    await page.goto(`./#/lancamentos${aba}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Lançamentos' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(await noHorizontalScroll(page), aba).toBe(true)
  }
})
