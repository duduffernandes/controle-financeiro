import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf } from '../../src/lib/months'

// "A receber" (31/12/26): gastos que eu pago por outras pessoas. Dados fictícios.
async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/areceber-${name}-${test.info().project.name}.png`, fullPage: true })
}
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
const month = monthOf(todayInSaoPaulo())

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const cats = (await edu.from('categories').select('id, name')).data as { id: string; name: string }[]
  const cat = cats.find((c) => c.name === 'Mercado')?.id ?? null
  const acc = await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Conta Principal', type: 'checking', reference_balance_cents: 500000, reference_date: `${month}-01` }).select('id').single<{ id: string }>()
  const rows = [
    { date: `${month}-01`, amount_cents: 18640, description: 'FARMACIA EXEMPLO' },
    { date: `${month}-01`, amount_cents: 23000, description: 'MERCADO EXEMPLO' },
  ]
  const ins = await edu.from('transactions').insert(rows.map((r) => ({ kind: 'expense', scope: 'personal', account_id: acc.data?.id, category_id: cat, needs_review: false, ...r })))
  expect(ins.error?.message ?? null).toBeNull()
})
test.afterAll(async () => { await resetFixtures() })

test('cadastrar pessoa, marcar gastos, ver o total, copiar e registrar o recebimento', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await login(page)
  // Meus gastos do mês: aba Categorias dos Lançamentos (o único grupo com gasto)
  const meusGastos = async (v: string) => {
    await page.goto('./#/lancamentos?aba=categorias')
    await expect(page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3 }) }).first()).toContainText(v)
  }
  await meusGastos('R$ 416,40')

  // 1. Ajustes → Perfil → Pessoas
  await page.goto('./#/ajustes?aba=perfil')
  const pessoas = page.getByRole('region', { name: 'Pessoas' })
  await pessoas.getByRole('button', { name: '+ Nova pessoa' }).click()
  const dlg = page.getByRole('dialog', { name: 'Nova pessoa' })
  await dlg.getByLabel('Nome').fill('Mãe Exemplo')
  await dlg.getByLabel('Cor: rosa').check({ force: true })
  await dlg.getByRole('button', { name: 'Salvar' }).click()
  await expect(pessoas.getByText('Mãe Exemplo')).toBeVisible()
  // nome repetido
  await pessoas.getByRole('button', { name: '+ Nova pessoa' }).click()
  await page.getByRole('dialog', { name: 'Nova pessoa' }).getByLabel('Nome').fill('mãe exemplo')
  await page.getByRole('dialog', { name: 'Nova pessoa' }).getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Já existe uma pessoa com esse nome.')).toBeVisible()
  await page.keyboard.press('Escape')

  // 2. Gasto inteiro da pessoa
  await page.goto('./#/lancamentos')
  await page.getByRole('link', { name: /Farmácia Exemplo/ }).click()
  let form = page.getByRole('dialog')
  await form.getByRole('radio', { name: 'Mãe Exemplo' }).click()
  await form.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('link', { name: /Farmácia Exemplo/ })).toContainText('Da Mãe Exemplo')

  // 3. Só uma parte
  await page.getByRole('link', { name: /Mercado Exemplo/ }).click()
  form = page.getByRole('dialog')
  await form.getByRole('radio', { name: 'Mãe Exemplo' }).click()
  await form.getByRole('checkbox', { name: 'Só uma parte' }).check()
  await form.getByLabel('Parte da Mãe Exemplo').fill('80,00')
  await form.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('link', { name: /Mercado Exemplo/ })).toContainText('R$ 80,00 da Mãe Exemplo')
  await shot(page, 'lancamentos')

  // 4. Meus gastos: só R$ 150,00 (230 − 80); a farmácia toda é da mãe
  await meusGastos('R$ 150,00')
  await page.goto('./')
  await expect(page.getByRole('region', { name: 'A receber' })).toContainText('R$ 266,40')

  // 5. Casa → A receber
  await page.goto('./#/casa?aba=receber')
  await expect(page.getByText('Só você vê esta aba.')).toBeVisible()
  const linha = page.getByRole('button', { name: /Mãe Exemplo/ })
  await expect(linha).toContainText('R$ 266,40')
  await expect(linha).toContainText('Em aberto')
  await noSideScroll(page)
  await linha.click()
  const det = page.getByRole('region', { name: 'Gastos da Mãe Exemplo' })
  await expect(det).toContainText('Farmácia Exemplo')
  await expect(det).toContainText('R$ 186,40')
  await expect(det).toContainText('R$ 80,00')
  await shot(page, 'casa')

  // 6. Copiar texto
  await det.getByRole('button', { name: 'Copiar texto' }).click()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('Total: R$ 266,40')
  expect(text).not.toContain('Conta Principal')

  // 7. Registrar o recebimento do total
  await det.getByRole('button', { name: '✓ Registrar recebimento' }).click()
  const rec = page.getByRole('dialog', { name: 'Recebimento da Mãe Exemplo' })
  await expect(rec.getByLabel('Valor recebido')).toHaveValue('266,40')
  await rec.getByRole('button', { name: 'Registrar' }).click()
  await expect(page.getByText('Recebimento registrado.')).toBeVisible()
  if (test.info().project.name !== 'computador-1440') await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /Mãe Exemplo/ })).toContainText('Acertado')
  await noSideScroll(page)

  // O recebimento não é receita: os gastos continuam R$ 150,00 e a caixa do Início some
  await meusGastos('R$ 150,00')
  await page.goto('./')
  await expect(page.getByRole('region', { name: 'A receber' })).toHaveCount(0)
})
