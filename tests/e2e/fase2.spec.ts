import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS } from '../db/helpers'

async function login(page: Page, who: 'eduardo' | 'camila') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

test('gasto da Casa aparece para o outro só com os campos permitidos', async ({ page }, info) => {
  const tag = info.project.name.includes('390') ? 'cel' : 'pc'
  const cardName = `Cartão secreto ${tag}`
  const desc = `Mercado do mês ${tag}`

  await login(page, 'eduardo')
  // Cadastra conta e cartão
  await page.goto('./#/contas')
  await page.getByRole('button', { name: '+ Nova conta' }).click()
  await page.getByLabel('Banco', { exact: true }).fill('Banco Fictício')
  await page.getByLabel('Apelido').fill(`Corrente ${tag}`)
  await page.getByLabel('Saldo em R$').fill('1.000,00')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('heading', { name: `Corrente ${tag}`, exact: true })).toBeVisible()

  await page.goto('./#/contas?aba=cartoes')
  await page.getByRole('button', { name: '+ Novo cartão' }).click()
  await page.getByLabel('Banco', { exact: true }).fill('Banco Fictício')
  await page.getByLabel('Apelido').fill(cardName)
  await page.getByLabel('4 últimos dígitos (opcional)').fill('9876')
  await page.getByLabel('Dia de fechamento').fill('3')
  await page.getByLabel('Dia de vencimento').fill('10')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('heading', { name: new RegExp(`^${cardName}.*9876$`) })).toBeVisible()

  // Lançamento rápido: valor primeiro, Casa, cartão, categoria
  await page.goto('./#/novo')
  await expect(page.getByRole('textbox', { name: /^Valor/ })).toBeFocused()
  // Nada mais largo que a tela (sem rolagem lateral)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('textbox', { name: /^Valor/ }).fill('234,56')
  await page.getByRole('radio', { name: 'Casa', exact: true }).click()
  await page.getByLabel('Descrição').fill(desc)
  await page.getByLabel('Conta ou cartão').selectOption({ label: cardName })
  await page.getByRole('button', { name: 'Alimentação', exact: true }).click()
  await page.getByRole('button', { name: 'Mercado', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Mercado', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Alimentação', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Lançamento salvo.')).toBeVisible()
  await expect(page.getByRole('link', { name: new RegExp(desc) })).toBeVisible()

  await page.goto('./#/ajustes?aba=seguranca')
  await page.getByRole('button', { name: 'Sair deste aparelho' }).click()
  await expect(page.getByLabel('E-mail')).toBeVisible()

  // Camila vê o gasto na Casa, sem cartão
  await login(page, 'camila')
  await page.goto('./#/casa?aba=lancamentos')
  const lista = page.getByRole('region', { name: 'Lançamentos da casa' })
  const item = lista.getByRole('button').filter({ hasText: desc })
  await expect(item).toBeVisible()
  await expect(item).toContainText('Eduardo')
  await expect(item).toContainText('Alimentação › Mercado')
  await expect(item).toContainText('R$ 234,56')
  await expect(page.locator('body')).not.toContainText(cardName)
  await expect(page.locator('body')).not.toContainText('9876')

  // Camila contesta (a conversa abre ao lado no computador e numa janela no celular)
  await item.click()
  await page.getByLabel('Comentário').fill('Foi mesmo esse valor?')
  await page.getByRole('button', { name: 'Contestar' }).click()
  await expect(page.getByRole('list', { name: 'Mensagens da conversa' })).toContainText('Você contestou')
  // Não pode editar o gasto do Eduardo
  await expect(page.getByRole('link', { name: 'Editar lançamento' })).toHaveCount(0)

  // Nos lançamentos pessoais dela, o gasto do Eduardo não aparece
  await page.goto('./#/lancamentos')
  await expect(page.locator('body')).not.toContainText(desc)
})
