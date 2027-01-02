import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'

// Ajustes → Importação: padrões personalizáveis e revisões do que já entrou. Dados FICTÍCIOS.
async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10)

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const card = await edu.from('cards').insert({ institution: 'Banco exemplo', nickname: 'Cartão exemplo', last4: '9002', closing_day: 20, due_day: 28 }).select('id').single<{ id: string }>()
  const b = await edu.from('import_batches').insert({ card_id: card.data?.id, format: 'pdf' }).select('id').single<{ id: string }>()
  const base = { kind: 'expense', scope: 'personal', amount_cents: 4590, card_id: card.data?.id }
  // Lançado à mão e, 20 dias depois, o mesmo vindo da fatura
  const r = await edu.from('transactions').insert([
    { ...base, date: iso(40), description: 'Academia do bairro' },
    { ...base, date: iso(20), description: 'ACADEMIA EXEMPLO', fingerprint: 'e'.repeat(64), import_batch_id: b.data?.id },
  ])
  expect(r.error).toBeNull()
})

test('padrões salvos ficam; revisão acha o lançado à mão repetido e "Não é" some para sempre', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/ajustes?aba=importacao')
  const padroes = page.getByRole('region', { name: 'Como a conferência decide' })
  await padroes.getByLabel('Lançado à mão até').fill('3')
  await padroes.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Padrões da importação salvos.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Como a conferência decide' }).getByLabel('Lançado à mão até')).toHaveValue('3')

  const mao = page.getByRole('region', { name: 'Lançados à mão repetidos' })
  await mao.getByRole('button', { name: 'Procurar' }).click()
  await expect(mao.getByRole('listitem')).toHaveCount(1)
  await expect(mao).toContainText('“Academia do bairro” (lançado à mão')
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(r.violations.map((v) => v.id)).toEqual([])
  await mao.getByRole('button', { name: 'Não é' }).click()
  await expect(mao.getByRole('listitem')).toHaveCount(0)
  await expect(mao).toContainText('Nada para corrigir.')
  await page.reload()
  await page.getByRole('region', { name: 'Lançados à mão repetidos' }).getByRole('button', { name: 'Procurar' }).click()
  await expect(page.getByRole('region', { name: 'Lançados à mão repetidos' })).toContainText('Nada para corrigir.')
  await page.getByRole('region', { name: 'Como a conferência decide' }).getByRole('button', { name: 'Voltar ao padrão' }).click()
  await expect(page.getByRole('region', { name: 'Como a conferência decide' }).getByLabel('Lançado à mão até')).toHaveValue('2')
})

test('Corrigir liga o manual e apaga o importado; Desfazer volta', async ({ page }) => {
  const edu = await signIn('eduardo')
  await edu.from('user_preferences').update({ dismissed: [] }).neq('owner_id', '00000000-0000-0000-0000-000000000000')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/ajustes?aba=importacao')
  const mao = page.getByRole('region', { name: 'Lançados à mão repetidos' })
  await mao.getByRole('button', { name: 'Procurar' }).click()
  await mao.getByRole('button', { name: 'Corrigir', exact: true }).click()
  await expect(page.getByText('Corrigido.')).toBeVisible()
  const rows = async () => ((await edu.from('transactions').select('description').ilike('description', 'academia%')).data ?? []).map((x: { description: string }) => x.description)
  await expect.poll(rows).toEqual(['Academia do bairro'])
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await expect(page.getByText('Correção desfeita.')).toBeVisible()
  await expect.poll(async () => (await rows()).sort()).toEqual(['ACADEMIA EXEMPLO', 'Academia do bairro'])
})
