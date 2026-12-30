import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'
import { fakeItauInvoicePdf } from './fakePdf'

async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

async function newCard(page: Page, nickname: string, last4: string) {
  await page.goto('./#/contas')
  await page.getByRole('button', { name: '+ Novo cartão' }).click()
  await page.getByLabel('Banco').fill('Itaú')
  await page.getByLabel('Apelido').fill(nickname)
  await page.getByLabel('4 últimos dígitos (opcional)').fill(last4)
  await page.getByLabel('Dia de fechamento').fill('30')
  await page.getByLabel('Dia de vencimento').fill('7')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText(nickname)).toBeVisible()
}

test.describe.configure({ mode: 'serial' })

test('fatura do Itaú em PDF: total, parcela na data de cobrança e cartão errado avisado', async ({ page }, info) => {
  const tag = info.project.name.includes('390') ? 'cel' : 'pc'
  const last4 = tag === 'cel' ? '1201' : '1202'
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Itaú', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  await login(page)
  await newCard(page, `Fatura PDF ${tag}`, last4)
  await newCard(page, `Outro cartão ${tag}`, tag === 'cel' ? '3301' : '3302')

  await page.goto('./#/importar')
  await page.getByLabel('De onde é o arquivo?').selectOption({ label: `Outro cartão ${tag} (Itaú)` })
  const file = { name: 'fatura-ficticia.pdf', mimeType: 'application/pdf', buffer: fakeItauInvoicePdf(last4) }
  await page.getByLabel('Escolher arquivo OFX, CSV, PDF ou Excel').setInputFiles(file)
  await expect(page.getByText(`Esta fatura é do cartão final ${last4}`)).toBeVisible()

  await page.getByLabel('De onde é o arquivo?').selectOption({ label: `Fatura PDF ${tag} (Itaú)` })
  await page.getByLabel('Escolher arquivo OFX, CSV, PDF ou Excel').setInputFiles(file)
  await expect(page.getByText(`Fatura do cartão final ${last4}, vence 07/12/2026.`)).toBeVisible()
  await expect(page.getByText('R$ 1.055,40').first()).toBeVisible()
  const curso = page.getByRole('listitem').filter({ hasText: 'CURSO EXEMPLO' })
  await expect(curso).toHaveCount(1)
  await expect(curso).toContainText('08/11/2026')
  await expect(curso).toContainText('parcela 11/12')
  await expect(page.getByRole('listitem').filter({ hasText: 'PADARIA FICTICIA' })).toHaveCount(1)
  // O cartão é pago pela conta corrente: o pagamento lido vira "pagamento de fatura" saindo dela
  const pay = page.getByRole('listitem').filter({ hasText: 'PAGAMENTO DEB AUTOMATIC' })
  await expect(pay.getByLabel('Tipo')).toHaveValue('card_payment')
  await expect(pay.getByLabel('Conta que pagou')).toHaveValue(acc.data?.id ?? '')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test.describe('já paguei', () => {
  test('registra o pagamento da fatura fechada e ela some dos avisos', async ({ page }) => {
    await resetFixtures()
    const edu = await signIn('eduardo')
    const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 500000, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
    const card = await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão Teste', closing_day: 5, due_day: 15, payment_account_id: acc.data?.id }).select('id').single<{ id: string }>()
    const today = todayInSaoPaulo()
    const lastMonth = shiftMonth(monthOf(today), -1)
    await edu.from('transactions').insert({ kind: 'expense', scope: 'personal', date: `${shiftMonth(lastMonth, -1)}-20`, amount_cents: 12345, card_id: card.data?.id, description: 'Compra fictícia' })
    await login(page)
    const faturas = page.getByRole('region', { name: 'Faturas dos cartões' })
    await expect(faturas.getByText('Fatura fechada a pagar:')).toBeVisible()
    await faturas.getByRole('button', { name: 'Ver detalhes de Cartão Teste' }).click()
    const detalhes = page.getByRole('dialog', { name: 'Cartão Cartão Teste' })
    await detalhes.getByRole('button', { name: /^Já paguei a fatura de Cartão Teste/ }).click()
    const dlg = page.getByRole('dialog', { name: 'Registrar pagamento da fatura' })
    await expect(dlg).toContainText('R$ 123,45')
    await expect(dlg.getByLabel('Paga com a conta')).toHaveValue(acc.data?.id ?? '')
    await dlg.getByRole('button', { name: 'Confirmar pagamento' }).click()
    await expect(faturas.getByText('Fatura fechada a pagar:')).toHaveCount(0)
    await detalhes.getByRole('button', { name: 'Fechar' }).click()
    await page.getByRole('button', { name: /^Avisos/ }).first().click()
    await expect(page.getByRole('dialog', { name: 'Avisos' })).not.toContainText('Cartão Teste')
  })
})

test('busca por valor e por período em todos os meses', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const today = todayInSaoPaulo()
  const old = `${shiftMonth(monthOf(today), -2)}-10`
  await edu.from('transactions').insert([
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 15090, account_id: acc.data?.id, description: 'Loja Recente' },
    { kind: 'expense', scope: 'personal', date: old, amount_cents: 15090, account_id: acc.data?.id, description: 'Mercado Antigo' },
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 15000, account_id: acc.data?.id, description: 'Outra Coisa' },
  ])
  await login(page)
  await page.goto('./#/lancamentos')
  await page.getByLabel('Buscar').fill('150,90')
  await expect(page.getByText('Loja Recente')).toBeVisible()
  await expect(page.getByText('Outra Coisa')).toHaveCount(0)
  await expect(page.getByText('Mercado Antigo')).toHaveCount(0)
  await page.getByRole('button', { name: /^Mais opções/ }).click()
  await page.getByRole('button', { name: /^Filtros/ }).click()
  await page.getByLabel('De', { exact: true }).fill(old)
  await expect(page.getByText('Mercado Antigo')).toBeVisible()
  await expect(page.getByText('em todos os meses')).toBeVisible()
  await page.getByRole('button', { name: 'Limpar período' }).click()
  await expect(page.getByText('Mercado Antigo')).toHaveCount(0)
})

test('atalho no novo lançamento preenche tudo e deixa o valor para conferir', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const today = todayInSaoPaulo()
  await edu.from('transactions').insert([1, 2, 3].map((i) => ({ kind: 'expense', scope: 'personal', date: today, amount_cents: 1200 + i * 25, account_id: acc.data?.id, description: 'Padaria Atalho' })))
  await login(page)
  await page.goto('./#/novo')
  await page.getByRole('button', { name: /^Atalho: Padaria Atalho, último valor R\$ 12,/ }).click()
  await expect(page.getByLabel('Descrição')).toHaveValue('Padaria Atalho')
  await expect(page.getByRole('textbox', { name: /^Valor/ })).toBeFocused()
  await expect(page.getByRole('textbox', { name: /^Valor/ })).toHaveValue('12,75')
})

test('ordem do Início com setas; meta mais próxima em Planejar › Economizar', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2026-01-01' })
  await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão Ordem', closing_day: 5, due_day: 15 })
  const goal = await edu.from('goals').insert({ scope: 'personal', name: 'Viagem fictícia', target_cents: 100000, target_date: `${shiftMonth(monthOf(todayInSaoPaulo()), 6)}-01` }).select('id').single<{ id: string }>()
  await edu.from('goal_contributions').insert({ goal_id: goal.data?.id, date: todayInSaoPaulo(), amount_cents: 40000 })
  await login(page)
  await expect(page.getByRole('region', { name: 'Faturas dos cartões' })).toBeVisible()
  // A meta mais próxima também aparece no Início, na linha Planejamento
  await expect(page.getByRole('region', { name: 'Meta mais próxima' })).toContainText('Viagem fictícia')

  const top = async (name: string | RegExp) => (await page.getByRole('region', { name }).first().boundingBox())?.y ?? 0
  const painel = 'Detalhes das contas'
  expect(await top(painel)).toBeLessThan(await top('Faturas dos cartões'))
  await page.getByRole('button', { name: 'Personalizar o Início' }).click()
  const dlg = page.getByRole('dialog', { name: 'Personalizar o Início' })
  await expect(dlg.getByRole('button', { name: 'Subir Detalhes das contas' })).toBeDisabled()
  await dlg.getByRole('button', { name: 'Subir Faturas dos cartões' }).click()
  await dlg.getByRole('button', { name: 'Pronto' }).click()
  await expect.poll(async () => (await top('Faturas dos cartões')) < (await top(painel))).toBe(true)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Faturas dos cartões' })).toBeVisible()
  await expect.poll(async () => (await top('Faturas dos cartões')) < (await top(painel))).toBe(true)

  // A meta mais próxima fica no topo de Planejar › Economizar
  await page.goto('./#/planejar')
  const meta = page.getByRole('region', { name: 'Meta mais próxima' })
  await expect(meta).toContainText('Viagem fictícia')
  await expect(meta).toContainText('40%')
  await expect(meta.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
})

test('abrir um grupo em "Categorias contra a média" mostra os 12 meses com a média', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const cats = await edu.from('categories').select('id, name')
  const mercado = (cats.data as { id: string; name: string }[] | null)?.find((c) => c.name === 'Mercado')?.id
  const m = monthOf(todayInSaoPaulo())
  await edu.from('transactions').insert([0, -1, -2].map((d) => ({
    kind: 'expense', scope: 'personal', date: `${shiftMonth(m, d)}-01`, amount_cents: 30000, account_id: acc.data?.id, category_id: mercado, description: 'Mercado fictício',
  })))
  await login(page)
  await page.goto('./#/analise')
  const sec = page.getByRole('region', { name: 'Categorias contra a média' })
  await sec.getByRole('button', { name: /Abrir Alimentação/ }).click()
  await expect(sec.getByRole('heading', { name: 'Últimos 12 meses de Alimentação' })).toBeVisible()
  await expect(sec.getByText(/Média de 2 meses com dados/).first()).toBeVisible()
  await sec.getByRole('button', { name: 'Todos os grupos' }).click()
  await expect(sec.getByRole('heading', { name: 'Últimos 12 meses de Alimentação' })).toHaveCount(0)
})

test('faturas antigas viram uma caixa só e podem ser marcadas como pagas de uma vez', async ({ page }) => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco', nickname: 'Corrente', type: 'checking', reference_balance_cents: 0, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const card = await edu.from('cards').insert({ institution: 'Banco', nickname: 'Cartão Velho', closing_day: 5, due_day: 15, payment_account_id: acc.data?.id }).select('id').single<{ id: string }>()
  const m = monthOf(todayInSaoPaulo())
  await edu.from('transactions').insert([-2, -3, -4].map((d) => ({ kind: 'expense', scope: 'personal', date: `${shiftMonth(m, d)}-02`, amount_cents: 10000, card_id: card.data?.id, description: 'Compra antiga' })))
  await login(page)
  const box = page.getByRole('region', { name: 'Faturas dos cartões' })
  await expect(box.getByText(/faturas fechadas a pagar/)).toBeVisible()
  await expect(box.getByRole('button', { name: /^Já paguei/ })).toHaveCount(0)
  await box.getByRole('button', { name: 'Ver detalhes de Cartão Velho' }).click()
  const detalhes = page.getByRole('dialog', { name: 'Cartão Cartão Velho' })
  await detalhes.getByRole('button', { name: 'Ver as faturas' }).click()
  await expect(detalhes.getByRole('button', { name: /^Já paguei/ }).first()).toBeVisible()
  await detalhes.getByRole('button', { name: 'Marcar todas como pagas' }).click()
  await page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Confirmar' }) }).last().getByRole('button', { name: 'Confirmar' }).click()
  await expect(box.getByText(/fechadas? a pagar/)).toHaveCount(0)
  const pays = await edu.from('transactions').select('date, invoice_due').eq('kind', 'card_payment')
  expect(pays.data?.length).toBe(3)
  for (const p of (pays.data ?? []) as { date: string; invoice_due: string }[]) expect(p.date <= p.invoice_due).toBe(true)
})
