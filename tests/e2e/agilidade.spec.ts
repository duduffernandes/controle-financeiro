import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'

// Atalhos de agilidade (01/01/27): desfazer no A revisar, teclado, número na barra, topo clicável,
// revisar só a importação, duplicar, regra a partir do lançamento e telas que lembram a aba. Dados fictícios.
async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const wide = () => test.info().project.name === 'computador-1440'
const nav = (page: Page) => page.locator('nav[aria-label="Principal"]:visible')
const today = todayInSaoPaulo()

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2026-09-01' }).select('id').single<{ id: string }>()
  await edu.from('cards').insert({ institution: 'Banco Fictício', nickname: 'Cartão Azul', closing_day: 5, due_day: 15, payment_account_id: acc.data?.id })
})

async function seedReview(description: string, n: number, extra: Record<string, unknown> = {}) {
  const edu = await signIn('eduardo')
  const acc = (await edu.from('accounts').select('id').eq('nickname', 'Corrente').single<{ id: string }>()).data?.id
  const rows = Array.from({ length: n }, (_, i) => ({ kind: 'expense', scope: 'personal', account_id: acc, category_id: null,
    needs_review: true, description, date: today, amount_cents: 1000 + i, ...extra }))
  await edu.from('transactions').insert(rows)
  return { edu, acc }
}
const reviewCount = async () => {
  const edu = await signIn('eduardo')
  return (await edu.from('transactions').select('id', { count: 'exact', head: true }).eq('needs_review', true)).count ?? 0
}

test('número de pendências na barra e números do topo levam às telas', async ({ page }) => {
  await seedReview('LOJA BARRA EXEMPLO', 2)
  const n = await reviewCount()
  await login(page)
  await expect(nav(page).getByRole('link', { name: `Lançamentos (${n} a revisar)` })).toBeVisible()
  await page.getByRole('link', { name: /ver os cartões/ }).click()
  await expect(page).toHaveURL(/#\/contas\?aba=cartoes/)
  await page.goto('./#/')
  await page.getByRole('link', { name: /ver a análise/ }).click()
  await expect(page).toHaveURL(/#\/analise/)
})

test('A revisar: salvar e desfazer (volta os lançamentos e apaga a regra nova)', async ({ page }) => {
  // Sozinha num lote de importação: assim o botão "Salvar os 2" aparece também no celular
  const edu = await signIn('eduardo')
  const acc = (await edu.from('accounts').select('id').eq('nickname', 'Corrente').single<{ id: string }>()).data?.id
  const batch = (await edu.from('import_batches').insert({ account_id: acc, format: 'csv' }).select('id').single<{ id: string }>()).data?.id
  await seedReview('LOJA DESFAZER EXEMPLO', 2, { import_batch_id: batch })
  await login(page)
  await page.goto(`./#/lancamentos?aba=revisar&lote=${batch}`)
  const grupo = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'LOJA DESFAZER EXEMPLO' }) })
  await grupo.getByRole('radio').first().click()
  await grupo.getByRole('checkbox', { name: 'Lembrar para as próximas compras aqui' }).check()
  await grupo.getByRole('button', { name: 'Salvar os 2' }).click()
  await expect(page.getByText('2 lançamentos revisados.')).toBeVisible()
  await expect.poll(async () => (await edu.from('category_rules').select('id').eq('pattern', 'loja desfazer exemplo')).data?.length).toBe(1)
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await expect(page.getByText('Pronto, voltou como estava.')).toBeVisible()
  const rows = (await edu.from('transactions').select('category_id, needs_review').eq('description', 'LOJA DESFAZER EXEMPLO')).data
  expect(rows).toEqual([{ category_id: null, needs_review: true }, { category_id: null, needs_review: true }])
  expect((await edu.from('category_rules').select('id').eq('pattern', 'loja desfazer exemplo')).data).toEqual([])
  await expect(grupo).toBeVisible()
  await edu.from('import_batches').delete().eq('id', batch ?? '')
})

test('A revisar no computador: 1 escolhe a categoria e Enter salva', async ({ page }) => {
  test.skip(!wide(), 'atalhos de teclado só no computador')
  const { edu } = await seedReview('AAA LOJA TECLADO EXEMPLO', 1)
  await login(page)
  await page.goto('./#/lancamentos?aba=revisar')
  await expect(page.getByText(/Atalhos:/)).toBeVisible()
  const grupo = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'AAA LOJA TECLADO EXEMPLO' }) })
  await grupo.getByRole('heading', { name: 'AAA LOJA TECLADO EXEMPLO' }).click()
  await page.keyboard.press('1')
  await expect(grupo.getByRole('radio').first()).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('Enter')
  await expect(page.getByText('1 lançamento revisado.')).toBeVisible()
  await expect.poll(async () => (await edu.from('transactions').select('needs_review').eq('description', 'AAA LOJA TECLADO EXEMPLO').single<{ needs_review: boolean }>()).data?.needs_review).toBe(false)
  await edu.from('transactions').delete().eq('description', 'AAA LOJA TECLADO EXEMPLO')
})

test('fim da importação: revisar só o que ela trouxe', async ({ page }) => {
  const { edu, acc } = await seedReview('LOJA FORA DO LOTE EXEMPLO', 1)
  const batch = (await edu.from('import_batches').insert({ account_id: acc, format: 'csv' }).select('id').single<{ id: string }>()).data?.id
  await seedReview('LOJA DO LOTE EXEMPLO', 1, { import_batch_id: batch })
  await login(page)
  await page.goto(`./#/lancamentos?aba=revisar&lote=${batch}`)
  await expect(page.getByText('Mostrando só os da importação que você acabou de fazer.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'LOJA DO LOTE EXEMPLO' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'LOJA FORA DO LOTE EXEMPLO' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ver todos a revisar' }).click()
  await expect(page).not.toHaveURL(/lote=/)
  await expect(page.getByText('Mostrando só os da importação')).toHaveCount(0)
  await edu.from('import_batches').delete().eq('id', batch ?? '')
  await edu.from('transactions').delete().eq('description', 'LOJA FORA DO LOTE EXEMPLO')
})

test('Duplicar e "sempre usar esta categoria" no lançamento', async ({ page }) => {
  const edu = await signIn('eduardo')
  const acc = (await edu.from('accounts').select('id').eq('nickname', 'Corrente').single<{ id: string }>()).data?.id
  const cats = (await edu.from('categories').select('id, name').eq('kind', 'expense').is('parent_id', null).order('name')).data as { id: string; name: string }[]
  const tx = (await edu.from('transactions').insert({ kind: 'expense', scope: 'personal', account_id: acc, category_id: cats[0]?.id,
    description: 'Padaria duplicar exemplo', date: '2026-10-05', amount_cents: 1234 }).select('id').single<{ id: string }>()).data?.id
  await login(page)
  await page.goto(`./#/lancamentos/${tx}`)
  // Trocar a categoria oferece a regra
  const outra = cats[1]?.name ?? ''
  await page.getByRole('group', { name: 'Categoria' }).getByRole('button', { name: outra, exact: true }).click()
  await page.getByRole('checkbox', { name: /Sempre usar esta categoria para “padaria duplicar exemplo”/ }).check()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect.poll(async () => (await edu.from('category_rules').select('category_id').eq('pattern', 'padaria duplicar exemplo')).data).toEqual([{ category_id: cats[1]?.id }])
  // Duplicar: mesmo valor e nome, data de hoje
  await expect(page).toHaveURL(/#\/lancamentos$/)
  await page.goto(`./#/lancamentos/${tx}`)
  const dup = page.getByRole('button', { name: 'Duplicar' })
  await dup.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await dup.click()
  await expect(page.getByText(/Cópia de “Padaria duplicar exemplo”/)).toBeVisible()
  await expect(page.getByRole('textbox', { name: /^Valor R\$/ })).toHaveValue('12,34')
  await expect(page.getByLabel('Data')).toHaveValue(today)
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect.poll(async () => (await edu.from('transactions').select('date').eq('description', 'Padaria duplicar exemplo').order('date')).data)
    .toEqual([{ date: '2026-10-05' }, { date: today }])
  await edu.from('transactions').delete().eq('description', 'Padaria duplicar exemplo')
  await edu.from('category_rules').delete().eq('pattern', 'padaria duplicar exemplo')
})

test('as telas lembram a aba ao voltar pelo menu', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('link', { name: /^Lançamentos/ }).click()
  await page.getByRole('button', { name: 'Recorrentes', exact: true }).click()
  await expect(page).toHaveURL(/aba=recorrentes/)
  await nav(page).getByRole('link', { name: 'Início' }).click()
  await nav(page).getByRole('link', { name: /^Lançamentos/ }).click()
  await expect(page).toHaveURL(/aba=recorrentes/)
  await expect(page.getByRole('button', { name: 'Recorrentes', exact: true })).toHaveAttribute('aria-current', 'page')
})
