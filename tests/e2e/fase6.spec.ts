import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'
import { monthOf, shiftMonth } from '../../src/lib/months'

async function login(page: Page, who: 'eduardo' | 'camila') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const past = [1, 2, 3, 4].map((k) => shiftMonth(monthOf(todayInSaoPaulo()), -k))

test.beforeEach(async () => {
  await resetFixtures()
  const e = await signIn('eduardo')
  const acc = (await e.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 500000, reference_date: '2020-01-01' }).select('id').single<{ id: string }>()).data
  const rows = past.flatMap((m) => [
    { kind: 'expense', date: `${m}-05`, amount_cents: 5590, description: 'NETFLIX', account_id: acc?.id, scope: 'personal' },
    { kind: 'expense', date: `${m}-08`, amount_cents: 3390, description: 'DISNEY PLUS', account_id: acc?.id, scope: 'personal' },
    { kind: 'expense', date: `${m}-10`, amount_cents: 12000, description: 'CLUBE DO VINHO', account_id: acc?.id, scope: 'household' },
  ])
  const r = await e.from('transactions').insert(rows)
  if (r.error) throw r.error
})

test('economizar: sugestões, vou fazer, ignorar e privacidade da visão Casa', async ({ page }) => {
  await login(page, 'eduardo')
  // Início mostra a principal sugestão
  await expect(page.getByRole('heading', { name: 'Principal sugestão' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Principal sugestão' }).or(page.locator('section', { has: page.getByRole('heading', { name: 'Principal sugestão' }) }))).toContainText('Cobrança recorrente: NETFLIX') // maior impacto anual (R$ 670,80)

  // Economizar agora fica em Planejar (primeira aba)
  await page.getByRole('link', { name: 'Ver todas em Planejamento ›' }).click()
  await expect(page.getByRole('navigation', { name: 'Seções do planejamento' }).getByRole('button', { name: 'Economizar' })).toHaveAttribute('aria-current', 'page')
  const list = page.getByRole('list', { name: 'Sugestões' })
  const streaming = list.getByRole('listitem').filter({ hasText: '2 serviços de streaming' })
  await expect(streaming).toContainText('R$ 406,80/ano') // cancelando o mais barato: 33,90 × 12
  await expect(streaming).toContainText('R$ 33,90 × 12 = R$ 406,80')
  await streaming.getByRole('button', { name: /Ver os lançamentos/ }).click()
  await expect(streaming.getByRole('link', { name: /DISNEY PLUS/ })).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)

  // Assinatura da Casa não aparece na visão Meu
  await expect(list).not.toContainText('CLUBE DO VINHO')

  await streaming.getByRole('button', { name: 'Vou fazer' }).click()
  await expect(page.getByRole('heading', { name: 'Vou fazer: acompanhamento' })).toBeVisible()
  await expect(page.getByText(/A economia aparece quando fechar o primeiro mês completo/)).toBeVisible()

  const netflix = list.getByRole('listitem').filter({ hasText: 'Cobrança recorrente: NETFLIX' })
  await netflix.getByRole('button', { name: /Mais opções/ }).click()
  await netflix.getByRole('button', { name: 'Ignorar' }).click()
  await expect(netflix).toHaveCount(0)
  await page.getByRole('button', { name: 'Adiadas e ignoradas (1)' }).click()
  await page.getByRole('button', { name: 'Voltar a mostrar' }).click()
  await expect(list.getByRole('listitem').filter({ hasText: 'Cobrança recorrente: NETFLIX' })).toBeVisible()

  // Visão Casa: só o que é Casa
  await page.getByRole('radio', { name: 'Casa' }).click()
  await expect(list.getByRole('listitem').filter({ hasText: 'CLUBE DO VINHO' })).toBeVisible()
  await expect(list).not.toContainText('NETFLIX')
  await page.getByRole('link', { name: 'Ajustes' }).filter({ visible: true }).first().click()
  await page.getByRole('button', { name: 'Sair deste aparelho' }).click()
  await expect(page.getByLabel('E-mail')).toBeVisible()

  // Camila: vê a sugestão da Casa, nada do pessoal do Eduardo, e o "vou fazer" dele não aparece para ela
  await login(page, 'camila')
  // O endereço antigo continua funcionando: vai para Planejar › Economizar
  await page.goto('./#/economizar')
  await expect(page.getByRole('heading', { name: 'Planejamento' })).toBeVisible()
  await expect(page.getByText(/Nenhuma sugestão agora/)).toBeVisible()
  await expect(page.getByText('NETFLIX')).toHaveCount(0)
  await page.goto('./#/economizar?de=casa')
  await expect(page.getByRole('list', { name: 'Sugestões' }).getByRole('listitem').filter({ hasText: 'CLUBE DO VINHO' })).toBeVisible()
  await expect(page.getByText('Vou fazer: acompanhamento')).toHaveCount(0)
})
