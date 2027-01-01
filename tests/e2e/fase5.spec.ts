import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'

async function login(page: Page, who: 'eduardo' | 'camila') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const today = todayInSaoPaulo()

test.beforeEach(async () => {
  await resetFixtures()
  const e = await signIn('eduardo')
  const cats = (await e.from('categories').select('id, name')).data as { id: string; name: string }[]
  const mercado = cats.find((c) => c.name === 'Mercado')?.id
  const acc = (await e.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 500000, reference_date: '2020-01-01' }).select('id').single<{ id: string }>()).data
  const card = (await e.from('cards').insert({ institution: 'Banco Fictício', nickname: 'Cartão Teste', closing_day: 3, due_day: 10 }).select('id').single<{ id: string }>()).data
  const r = await e.from('transactions').insert([
    { kind: 'expense', date: today, amount_cents: 8500, description: 'Mercado do bairro', account_id: acc?.id, category_id: mercado },
    { kind: 'expense', date: today, amount_cents: 8990, description: 'LOJA X PARC 03/10', card_id: card?.id, installment_number: 3, installment_total: 10 },
  ])
  if (r.error) throw r.error
})

test('planejamento: orçamento, conta da casa, calendário, parcelas e meta', async ({ page }) => {
  await login(page, 'eduardo')
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Planejamento' }).first().click()
  await expect(page.getByRole('heading', { name: 'Planejamento' })).toBeVisible()
  // Economizar é a primeira aba; o orçamento vem logo depois
  await expect(page.getByRole('navigation', { name: 'Seções do planejamento' }).getByRole('button', { name: 'Economizar' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('navigation', { name: 'Seções do planejamento' }).getByRole('button', { name: 'Orçamento' }).click()

  // Orçamento pessoal: Mercado 100,00 com 85,00 gastos → aviso de 80%
  await page.getByRole('button', { name: '+ Novo limite' }).click()
  await page.getByLabel('Categoria').selectOption({ label: 'Alimentação › Mercado' })
  await page.getByLabel('Limite por mês').fill('100,00')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('img', { name: /Mercado: 85% do limite/ })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Mercado' })).toContainText('Perto do limite')
  expect(await noHorizontalScroll(page)).toBe(true)

  // Conta da Casa vencendo hoje
  await page.getByRole('button', { name: 'Contas a pagar' }).click()
  await page.getByRole('radio', { name: 'Casa' }).click()
  // "Quem vê o quê" curto, sempre à mostra
  await expect(page.getByText('Quem vê o quê: os dois veem e editam')).toBeVisible()
  await page.getByRole('button', { name: '+ Nova conta' }).click()
  await page.getByLabel('Nome').fill('Aluguel')
  await page.getByLabel('Valor', { exact: true }).fill('1.000,00')
  await page.getByLabel('Vencimento').fill(today)
  await page.getByRole('button', { name: 'Salvar' }).click()
  const item = page.getByRole('listitem').filter({ hasText: 'Aluguel' }).filter({ hasText: 'Vence hoje' })
  await expect(item).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)

  // Exporta para o calendário
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar para o calendário (.ics)' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('contas-da-casa.ics')
  const ics = readFileSync(await file.path(), 'utf8')
  expect(ics).toContain('SUMMARY:Vence: Aluguel (R$ 1.000\\,00)')
  expect(ics).toContain('RRULE:FREQ=MONTHLY')

  // Início: disponível de verdade = saldo − fatura em aberto − contas até o fim do mês
  await page.goto('./#/')
  await expect(page.getByRole('region', { name: 'Próximos 30 dias' })).toContainText('Vence hoje')
  await expect(page.getByRole('region', { name: 'Orçamento do mês' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toContainText(/Livre após faturas\s*R\$ 3\.825,10/) // 5.000 − 85,00 (mercado) − 89,90 (fatura em aberto) − 1.000,00 (aluguel)
  // Painel: saldo da conta corrente em destaque e a fatura aberta de cada cartão
  const saldo = page.getByRole('region', { name: 'Saldo na conta' })
  await expect(saldo).toContainText('R$ 4.915,00') // 5.000 − 85,00 (mercado no débito)
  const faturas = page.getByRole('region', { name: 'Faturas dos cartões' })
  await expect(faturas.getByText('Fatura aberta')).toBeVisible()
  await expect(faturas).toContainText('R$ 89,90')
  await page.getByRole('button', { name: /Ver em tabela/ }).first().click()
  await expect(page.getByRole('table').first()).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)

  // Marca como paga: sai do disponível
  await page.goto('./#/planejar?aba=contas&de=casa')
  await item.getByRole('button', { name: /✓ Paguei/ }).click()
  await expect(page.getByRole('heading', { name: /^Pagas em / })).toBeVisible()

  // Parcelas: 3/10 importada (na fatura aberta) projeta as 7 que faltam
  await page.getByRole('button', { name: 'Parcelas e faturas' }).click()
  await page.getByText('Faturas e parcelamentos').click()
  await expect(page.getByText(/3 de 10 já faturadas/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Cartão Teste', level: 3 })).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)

  // Meta da Casa
  await page.getByRole('button', { name: 'Metas' }).click()
  await page.getByRole('radio', { name: 'Casa' }).click()
  await page.getByRole('button', { name: '+ Criar meta' }).click()
  await page.getByLabel('Nome da meta').fill('Sofá novo')
  await page.getByLabel('Quanto quer juntar').fill('3.000,00')
  await page.getByRole('button', { name: 'Criar meta' }).click()
  await page.getByRole('button', { name: 'Registrar aporte' }).click()
  await page.getByLabel('Valor', { exact: true }).fill('500,00')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('img', { name: 'Sofá novo: 17%' })).toBeVisible()

  await page.goto('./#/ajustes?aba=seguranca')
  await page.getByRole('button', { name: 'Sair deste aparelho' }).click()
  await expect(page.getByLabel('E-mail')).toBeVisible()

  // Camila vê a conta e a meta da Casa, mas não o orçamento pessoal do Eduardo
  await login(page, 'camila')
  await page.goto('./#/planejar?aba=contas&de=casa')
  await expect(page.getByText('Aluguel').first()).toBeVisible()
  await page.goto('./#/planejar?aba=metas&de=casa')
  await expect(page.getByText('Sofá novo').first()).toBeVisible()
  await page.goto('./#/planejar?aba=orcamento&de=meu')
  await expect(page.getByText(/Nenhum limite ainda/)).toBeVisible()
})
