import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthLabel, monthOf, shiftMonth } from '../../src/lib/months'

async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity))
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(' | ')}`)).toEqual([])
}

test.describe.configure({ mode: 'serial' })
// Não deixa lançamentos (e atalhos) para os testes dos outros arquivos
test.afterAll(async () => { await resetFixtures() })

test('regras de importação: criar com prévia, aplicar aos lançamentos que já existem e editar', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const today = todayInSaoPaulo()
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 4500, account_id: acc.data?.id, description: 'FARMACIA EXEMPLO CENTRO', needs_review: true },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 1200, account_id: acc.data?.id, description: 'Farmácia Exemplo', needs_review: true },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 999, account_id: acc.data?.id, description: 'PADARIA EXEMPLO', needs_review: true },
  ])
  await login(page)
  await page.goto('./#/ajustes')
  const regras = page.getByRole('region', { name: 'Regras de importação' })
  await regras.getByRole('button', { name: 'Nova regra' }).click()
  const form = regras.getByRole('form', { name: 'Nova regra' })
  await form.getByLabel('A descrição começa com').fill('Farmácia Exemplo')
  await expect(form).toContainText('A regra procura: “farmacia exemplo”')
  await form.getByLabel('Categoria').selectOption({ label: 'Saúde › Farmácia' })
  await expect(form).toContainText('Esta regra pega 2 lançamentos que você já tem, 2 com outra categoria')
  await expect(form.getByLabel(/Aplicar também a esses 2 lançamentos/)).toBeChecked()
  await axe(page)
  await form.getByRole('button', { name: 'Salvar regra' }).click()
  await expect(page.getByText('Regra salva. 2 lançamentos mudaram de categoria.')).toBeVisible()
  await expect(regras).toContainText('“farmacia exemplo” → Saúde › Farmácia')

  // Os lançamentos antigos mudaram; o que a regra não pega ficou como estava
  const rows = (await edu.from('transactions').select('description, category_id, needs_review')).data as { description: string; category_id: string | null; needs_review: boolean }[]
  expect(rows.filter((r) => r.category_id !== null).map((r) => r.description).sort()).toEqual(['FARMACIA EXEMPLO CENTRO', 'Farmácia Exemplo'])
  expect(rows.find((r) => r.description === 'PADARIA EXEMPLO')?.needs_review).toBe(true)

  // Editar: muda a categoria e marca Casa
  await regras.getByRole('button', { name: 'Editar regra farmacia exemplo' }).click()
  const edit = regras.getByRole('form', { name: 'Editar regra' })
  await edit.getByLabel('Categoria').selectOption({ label: 'Saúde' })
  await edit.getByLabel('Pessoal ou Casa (na importação)').selectOption('household')
  await edit.getByLabel(/Aplicar também/).uncheck()
  await edit.getByRole('button', { name: 'Salvar regra' }).click()
  await expect(regras).toContainText('“farmacia exemplo” → Saúde · Casa')
  const after = (await edu.from('transactions').select('description, scope')).data as { description: string; scope: string }[]
  expect(after.every((r) => r.scope === 'personal')).toBe(true)

  // Texto que já tem regra: avisa em vez de duplicar
  await regras.getByRole('button', { name: 'Nova regra' }).click()
  await regras.getByLabel('A descrição começa com').fill('FARMACIA EXEMPLO')
  await regras.getByLabel('Categoria').selectOption({ label: 'Saúde' })
  await regras.getByRole('button', { name: 'Salvar regra' }).click()
  await expect(regras).toContainText('Já existe uma regra para “farmacia exemplo”')
})

test('Início: saldo e previsto lado a lado, fluxo com tudo o que saiu da conta, mês e média no topo', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const today = todayInSaoPaulo()
  const month = monthOf(today)
  const prev = shiftMonth(month, -1)
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2025-01-01' }).select('id').single<{ id: string }>()
  const card = await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão Fluxo', closing_day: 28, due_day: 5, payment_account_id: acc.data?.id }).select('id').single<{ id: string }>()
  const a = acc.data?.id
  const r = await edu.from('transactions').insert([
    { kind: 'income', scope: 'personal', date: `${prev}-01`, amount_cents: 200000, account_id: a, description: 'Salário fictício' },
    { kind: 'expense', scope: 'personal', date: `${prev}-01`, amount_cents: 50000, account_id: a, description: 'Gasto antigo' },
    { kind: 'income', scope: 'personal', date: `${month}-01`, amount_cents: 500000, account_id: a, description: 'Salário fictício' },
    { kind: 'expense', scope: 'personal', date: `${month}-01`, amount_cents: 30000, account_id: a, description: 'Mercado fictício' },
    { kind: 'card_payment', scope: 'personal', date: `${month}-01`, amount_cents: 20000, account_id: a, card_id: card.data?.id, description: 'Pagamento fatura' },
  ])
  if (r.error) throw r.error
  await login(page)

  // Saldo resumido no Início: valor, livre após faturas e previsto no mesmo cartão
  const saldo = page.getByRole('region', { name: 'Saldo na conta' })
  await expect(saldo).toContainText('R$ 7.000,00') // 1.000 + 2.000 − 500 + 5.000 − 300 − 200
  await expect(saldo).toContainText('Livre após faturas')
  await expect(saldo).toContainText(/Previsto p\/ \d\d\/\d\d/)
  await expect(page.getByRole('region', { name: /^Previsto para/ })).toHaveCount(0)

  // Fluxo: saídas = tudo o que saiu da conta, inclusive o pagamento da fatura
  const fluxo = page.getByRole('region', { name: `Fluxo de ${monthLabel(month).toLowerCase().replace(/ de \d{4}$/, '')}` })
  await expect(fluxo.getByRole('link', { name: /Entradas/ })).toContainText('R$ 5.000,00')
  await expect(fluxo.getByRole('link', { name: /Saídas/ })).toContainText('R$ 500,00')
  await expect(fluxo).toContainText('R$ 4.500,00')
  await expect(fluxo).toContainText('entrou mais do que saiu')
  await axe(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  // Média de 1 a 12 meses no topo
  await page.getByRole('button', { name: /^Média: 3 meses/ }).click()
  const dlg = page.getByRole('dialog', { name: 'Meses na média' })
  await dlg.getByLabel(/Usar os últimos/).fill('7')
  await dlg.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.getByRole('button', { name: /^Média: 7 meses/ })).toBeVisible()

  // Mês passado: tudo passa a ser daquele mês
  const toolbar = page.getByRole('toolbar', { name: 'Mês e média do Início' })
  await toolbar.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(page).toHaveURL(new RegExp(`mes=${prev}`))
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toContainText('R$ 2.500,00')
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toContainText(`no fim de ${monthLabel(prev).toLowerCase().replace(/ de \d{4}$/, '')}`)
  await expect(page.getByRole('region', { name: 'Saldo no fim do mês' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: `Fluxo de ${monthLabel(prev).toLowerCase().replace(/ de \d{4}$/, '')}` })).toContainText('R$ 1.500,00')
  await expect(page.getByRole('region', { name: 'Próximos 30 dias' })).toHaveCount(0)
  await toolbar.getByRole('button', { name: 'Próximo mês' }).click()
  await expect(page).not.toHaveURL(/mes=/)
  await toolbar.getByRole('button', { name: 'Mês anterior' }).click()
  await page.getByRole('button', { name: 'Voltar para hoje' }).click()
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toContainText('Previsto p/')
  // Os detalhes do saldo ficam na tela Análise: saldo e previsto lado a lado
  await page.getByRole('link', { name: 'Ver em Análise ›' }).click()
  await expect(page.getByRole('region', { name: /^Previsto para/ })).toBeVisible()
  const [b1, b2] = [await page.getByRole('region', { name: 'Saldo na conta' }).boundingBox(), await page.getByRole('region', { name: /^Previsto para/ }).boundingBox()]
  expect(Math.abs((b1?.y ?? 0) - (b2?.y ?? 1))).toBeLessThan(2)
})

test('celular: o botão + abre "Novo lançamento" e "Importar arquivo"', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-390', 'só no celular')
  await resetFixtures()
  await page.emulateMedia({ reducedMotion: 'reduce' }) // o + pulsa de leve; sem movimento o clique é estável
  await login(page)
  const mais = page.getByRole('button', { name: /^Adicionar/ })
  await expect(mais).toHaveAttribute('aria-expanded', 'false')
  await mais.click()
  await expect(page.getByRole('link', { name: 'Importar arquivo' })).toBeVisible()
  await axe(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link', { name: 'Importar arquivo' })).toHaveCount(0)
  await expect(mais).toBeFocused()
  await mais.click()
  await page.getByRole('link', { name: 'Importar arquivo' }).click()
  await expect(page).toHaveURL(/#\/importar/)
  // Na tela de importar o + some (é um formulário); volta pelo Início da barra de baixo
  await expect(page.getByRole('button', { name: /^Adicionar/ })).toHaveCount(0)
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Início' }).last().click()
  await page.getByRole('button', { name: /^Adicionar/ }).click()
  await page.getByRole('link', { name: 'Novo lançamento' }).click()
  await expect(page).toHaveURL(/#\/novo/)
})
