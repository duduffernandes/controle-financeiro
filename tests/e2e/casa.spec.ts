import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthLabel, monthOf, shiftMonth } from '../../src/lib/months'

// Tela Casa redesenhada: Resumo, Lançamentos da casa (conversa) e Acerto 50/50, com Eduardo e Camila. Dados fictícios.
async function login(page: Page, who: 'eduardo' | 'camila') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/casa-${name}-${test.info().project.name}.png`, fullPage: true })
}
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Seções da Casa' })

const month = monthOf(todayInSaoPaulo())
const prev = shiftMonth(month, -1)

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const [edu, cami] = await Promise.all([signIn('eduardo'), signIn('camila')])
  const cats = (await edu.from('categories').select('id, name')).data as { id: string; name: string }[]
  const cat = (n: string) => cats.find((c) => c.name === n)?.id ?? null
  const accE = await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Conta do Edu', type: 'checking' }).select('id').single<{ id: string }>()
  const accC = await cami.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Conta da Cami', type: 'checking' }).select('id').single<{ id: string }>()
  const base = { card_id: null, needs_review: false, scope: 'household', kind: 'expense' }
  const rowsE = [3, 2, 1].map((k) => ({ ...base, account_id: accE.data?.id, date: `${shiftMonth(month, -k)}-01`, amount_cents: 60000, description: 'Mercado exemplo', category_id: cat('Mercado') }))
  rowsE.push({ ...base, account_id: accE.data?.id, date: `${month}-01`, amount_cents: 14250, description: 'Mercado contestado', category_id: cat('Mercado') })
  rowsE.push({ ...base, account_id: accE.data?.id, date: `${month}-01`, amount_cents: 150000, description: 'Aluguel exemplo', category_id: cat('Moradia') })
  rowsE.push({ ...base, scope: 'personal', account_id: accE.data?.id, date: `${month}-01`, amount_cents: 9900, description: 'Gasto pessoal do Edu', category_id: null })
  const e = await edu.from('transactions').insert(rowsE).select('id, description')
  expect(e.error).toBeNull()
  const c = await cami.from('transactions').insert([
    { ...base, account_id: accC.data?.id, date: `${prev}-01`, amount_cents: 10000, description: 'Internet exemplo', category_id: null },
    { ...base, account_id: accC.data?.id, date: `${month}-01`, amount_cents: 3800, description: 'Padaria exemplo', category_id: cat('Mercado') },
  ])
  expect(c.error).toBeNull()
  const disputed = (e.data as { id: string; description: string }[]).find((x) => x.description === 'Mercado contestado')
  const com = await cami.from('expense_comments').insert({ transaction_id: disputed?.id, kind: 'dispute', body: 'Acho que foi pessoal' })
  expect(com.error).toBeNull()
})

test('Resumo: total, quem pagou, acerto do mês e o que precisa de atenção', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page, 'eduardo')
  // A contestação vira aviso no sino
  await page.getByRole('button', { name: /^Avisos/ }).first().click()
  await expect(page.getByRole('dialog', { name: 'Avisos' }).getByRole('link', { name: /Camila contestou: Mercado contestado/ })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.goto('./#/casa')
  await expect(page.getByRole('heading', { level: 1, name: 'Casa' })).toBeVisible()
  // 142,50 + 1.500,00 + 38,00 = 1.680,50; (1.642,50 − 38,00) ÷ 2 = 802,25
  await expect(page.getByText(/R\$ 1\.680,50 em .* · Camila deve R\$ 802,25 a você/)).toBeVisible()
  await expect(tabs(page).getByRole('button', { name: /Lançamentos da casa\s*\(1\)/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Gastos da casa' })).toContainText('R$ 1.680,50')
  await expect(page.getByRole('region', { name: 'Gastos da casa' })).toContainText('Média R$ 633,33')
  await expect(page.getByRole('region', { name: 'Quem pagou' })).toContainText('Você pagou')
  await expect(page.getByRole('region', { name: 'Quem pagou' })).toContainText('Você 98% · Camila 2%')
  const acerto = page.getByRole('region', { name: 'Acerto do mês' })
  await expect(acerto).toContainText('Camila deve R$ 802,25 a você')
  // Pendente: 802,25 + 250,00 + 300,00 + 300,00; 3 meses passados sem fechar
  await expect(acerto).toContainText('R$ 1.652,25')
  const atencao = page.getByRole('region', { name: 'Precisa de atenção' })
  await expect(atencao).toContainText('Camila contestou “Mercado contestado” de R$ 142,50')
  await expect(atencao).toContainText(`${monthLabel(prev)} ainda não foi fechado`)
  await expect(page.getByRole('region', { name: 'Por categoria' })).toContainText('Moradia')
  await expect(page.getByRole('region', { name: 'Últimos 4 meses' })).toBeVisible()
  // Nada pessoal: nem banco nem gasto pessoal
  await expect(page.locator('body')).not.toContainText('Gasto pessoal do Edu')
  await expect(page.locator('body')).not.toContainText('Conta do Edu')
  await expect(page.getByText('Quem vê o quê:')).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'resumo')

  // "Ver conversa" abre a aba Lançamentos com a conversa daquele gasto
  await atencao.getByRole('link', { name: /Ver conversa/ }).click()
  await expect(page.getByText('Acho que foi pessoal')).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'conversa')
  // Eduardo pagou: pode editar e resolver; não contesta o próprio gasto
  await expect(page.getByRole('link', { name: 'Editar lançamento' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Contestar' })).toHaveCount(0)
  await page.getByLabel('Comentário').fill('Verdade, vou separar.')
  await page.getByRole('button', { name: 'Marcar como resolvido' }).click()
  await expect(page.getByRole('list', { name: 'Mensagens da conversa' })).toContainText('Você resolveu')
  await expect(tabs(page).getByRole('button', { name: 'Lançamentos da casa', exact: true })).toBeVisible()
})

test('Lançamentos da casa: filtros e conversa da Camila (só comenta o que não pagou)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page, 'camila')
  await page.goto('./#/casa?aba=lancamentos')
  const lista = page.getByRole('region', { name: 'Lançamentos da casa' })
  await expect(lista.getByRole('button')).toHaveCount(3)
  await expect(page.getByText(/3 lançamentos/)).toBeVisible()
  // Filtro: quem pagou = Você (no celular os filtros ficam numa janela)
  const wide = test.info().project.name === 'computador-1440'
  if (!wide) await page.getByRole('button', { name: /^Filtros/ }).click()
  await page.getByRole('radiogroup', { name: 'Quem pagou' }).getByRole('radio', { name: 'Você' }).click()
  if (!wide) await page.getByRole('button', { name: /^Ver 1 gasto/ }).click()
  await expect(lista.getByRole('button')).toHaveCount(1)
  await expect(lista).toContainText('Padaria exemplo')
  await shot(page, 'lancamentos')
  // A busca também filtra
  await page.goto('./#/casa?aba=lancamentos&q=aluguel')
  await expect(lista.getByRole('button')).toHaveCount(1)
  await lista.getByRole('button').filter({ hasText: 'Aluguel exemplo' }).click()
  await expect(page.getByRole('link', { name: 'Editar lançamento' })).toHaveCount(0)
  await page.getByLabel('Comentário').fill('Já vou mandar o Pix')
  await page.getByRole('button', { name: 'Comentar' }).click()
  await expect(page.getByRole('list', { name: 'Mensagens da conversa' })).toContainText('Já vou mandar o Pix')
  await expect(page.getByRole('button', { name: 'Contestar' })).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
})

test('Acerto 50/50: a Camila fecha o mês e registra o Pix; o Eduardo vê e não desfaz', async ({ page }) => {
  page.on('dialog', (d) => void d.accept())
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page, 'camila')
  await page.goto('./#/casa?aba=acerto')
  await expect(page.getByText('Saldo pendente: Você deve R$ 1.652,25 a Eduardo')).toBeVisible()
  const meses = page.getByRole('region', { name: 'Meses' })
  const anterior = meses.getByRole('listitem').filter({ hasText: monthLabel(prev) }).first()
  await expect(anterior).toContainText('Você deve R$ 250,00 a Eduardo')
  await anterior.getByRole('button', { name: `Fechar mês de ${monthLabel(prev)}` }).click()
  await expect(anterior).toContainText('Fechado')
  // O mês atual não fecha ainda
  await expect(meses.getByRole('button', { name: `Fechar mês de ${monthLabel(month)}` })).toHaveCount(0)

  const pix = page.getByRole('region', { name: 'Registrar Pix de acerto' })
  await expect(pix.getByLabel('Valor')).toHaveValue('1.652,25')
  await pix.getByLabel('Valor').fill('250,00')
  await pix.getByLabel('Observação (opcional)').fill('acerto exemplo')
  await pix.getByRole('button', { name: 'Registrar', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Saldo pendente' })).toContainText('Você deve R$ 1.402,25 a Eduardo.')
  const pixes = page.getByRole('region', { name: 'Pix registrados' })
  await expect(pixes).toContainText('Você → Eduardo')
  await expect(pixes.getByRole('button', { name: /Desfazer/ })).toHaveCount(1)
  // A Camila só vê a conta dela no formulário, nunca a do Eduardo
  await expect(page.locator('body')).not.toContainText('Conta do Edu')
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'acerto')

  await page.goto('./#/ajustes?aba=seguranca')
  await page.getByRole('button', { name: 'Sair deste aparelho' }).click()
  await expect(page.getByLabel('E-mail')).toBeVisible()
  await login(page, 'eduardo')
  await page.goto('./#/casa?aba=acerto')
  await expect(page.getByRole('region', { name: 'Pix registrados' })).toContainText('Camila → você')
  await expect(page.getByRole('region', { name: 'Pix registrados' }).getByRole('button', { name: /Desfazer/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Meses' }).getByRole('listitem').filter({ hasText: monthLabel(prev) }).first()).toContainText('Fechado')
  await expect(page.locator('body')).not.toContainText('Conta da Cami')
})

test('letra Maior no celular: Casa sem rolagem lateral', async ({ page }) => {
  test.skip(test.info().project.name === 'computador-1440', 'só no celular')
  await page.addInitScript(() => localStorage.setItem('cf-prefs', JSON.stringify({ fontScale: 'maior' })))
  await login(page, 'eduardo')
  for (const aba of ['', '?aba=lancamentos', '?aba=acerto']) {
    await page.goto(`./#/casa${aba}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Casa' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expect(page.getByText('Quem vê o quê:')).toBeVisible()
    expect(await noHorizontalScroll(page), aba).toBe(true)
  }
})
