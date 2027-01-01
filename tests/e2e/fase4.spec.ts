import { todayInSaoPaulo } from '../../src/lib/dates'
import { expect, test, type Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'

async function login(page: Page, who: 'eduardo' | 'camila') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

async function seed(c: SupabaseClient, rows: Record<string, unknown>[]) {
  const { data: acc, error } = await c.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking' }).select('id').single<{ id: string }>()
  if (error || !acc) throw error ?? new Error('sem conta')
  const r = await c.from('transactions').insert(rows.map((x) => ({ account_id: acc.id, scope: 'personal', ...x })))
  if (r.error) throw r.error
}

const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test.beforeEach(async () => {
  // Banco local limpo para os números conferirem exatamente com o exemplo manual
  await resetFixtures()
  const [e, c] = await Promise.all([signIn('eduardo'), signIn('camila')])
  await seed(e, [
    { kind: 'expense', date: '2026-10-15', amount_cents: 100000, description: 'Gastos de outubro' },
    { kind: 'expense', date: '2026-11-05', amount_cents: 40001, description: 'Mercado', scope: 'household' },
    { kind: 'expense', date: '2026-11-10', amount_cents: 20000, description: 'Luz', scope: 'household' },
    { kind: 'refund', date: '2026-11-12', amount_cents: 5000, description: 'Estorno mercado', scope: 'household' },
    { kind: 'expense', date: '2026-11-08', amount_cents: 8000, description: 'Restaurante' },
    { kind: 'expense', date: '2026-11-09', amount_cents: 10000, description: 'Parcela 1/3' },
  ])
  await seed(c, [
    { kind: 'expense', date: '2026-11-15', amount_cents: 12000, description: 'Farmácia', scope: 'household' },
    { kind: 'expense', date: '2026-11-20', amount_cents: 10000, description: 'Internet', scope: 'household' },
  ])
})

test('acerto da casa e média conferem com o exemplo manual', async ({ page }) => {
  page.on('dialog', (d) => void d.accept())
  await login(page, 'camila')
  await page.goto('./#/casa?aba=acerto')
  const meses = page.getByRole('region', { name: 'Meses' })
  const nov = meses.getByRole('listitem').filter({ hasText: 'Novembro de 2026' }).first()
  await expect(nov).toContainText('Você deve R$ 165,00 a Eduardo')
  // Total 770,01; Eduardo pagou 550,01; Camila 220,00
  await expect(nov).toContainText('R$ 770,01')
  await expect(nov).toContainText('R$ 550,01')
  await expect(nov).toContainText('R$ 220,00')
  expect(await noHorizontalScroll(page)).toBe(true)

  // Pix parcial de R$ 100,00, depois o restante
  const saldo = page.getByRole('group', { name: 'Saldo pendente' })
  const pix = page.getByRole('region', { name: 'Registrar Pix de acerto' })
  await expect(saldo).toContainText('Você deve R$ 165,00 a Eduardo.')
  await expect(pix.getByLabel('Valor')).toHaveValue('165,00')
  await pix.getByLabel('Valor').fill('100,00')
  await pix.getByRole('button', { name: 'Registrar', exact: true }).click()
  await expect(saldo).toContainText('Você deve R$ 65,00 a Eduardo.')
  await expect(pix.getByLabel('Valor')).toHaveValue('65,00')
  await pix.getByRole('button', { name: 'Registrar', exact: true }).click()
  await expect(saldo).toContainText('Ninguém deve nada.')

  // Fecha novembro (a Camila também pode)
  await meses.getByRole('button', { name: 'Fechar mês de Novembro de 2026' }).click()
  await expect(nov).toContainText('Fechado')

  // Camila: meu custo real de novembro = metade da casa pela regra do acerto
  await page.goto('./#/')
  const media = page.getByRole('region', { name: 'Mês contra a média' })
  // Volta até novembro de 2026 (quantos meses depende de hoje)
  const [y, m] = todayInSaoPaulo().split('-').map(Number) as [number, number]
  for (let k = (y - 2026) * 12 + (m - 11); k > 0; k--) {
    await page.getByRole('toolbar', { name: 'Mês e média do Início' }).getByRole('button', { name: 'Mês anterior' }).click()
  }
  await expect(media).toContainText('Meu custo real em novembro de 2026')
  await expect(media).toContainText('R$ 385,00')
  await page.goto('./#/ajustes?aba=seguranca')
  await page.getByRole('button', { name: 'Sair deste aparelho' }).click()
  await expect(page.getByLabel('E-mail')).toBeVisible()

  // Eduardo: vê o fechamento e o histórico; seu custo real e a média
  await login(page, 'eduardo')
  await page.goto('./#/casa?aba=acerto')
  const pixes = page.getByRole('region', { name: 'Pix registrados' })
  await expect(pixes.getByRole('listitem').filter({ hasText: 'Camila → você' }).filter({ hasText: 'R$ 100,00' })).toBeVisible()
  // Só quem registrou desfaz
  await expect(pixes.getByRole('button', { name: /Desfazer/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Meses' }).getByRole('listitem').filter({ hasText: 'Novembro de 2026' }).first()).toContainText('Fechado')

  // Início: o resumo no painel 2; o detalhe completo fica na tela Análise
  await page.goto('./#/?mes=2026-11')
  await expect(page.getByRole('region', { name: 'Mês contra a média' })).toContainText('-43% vs média')
  await page.getByRole('link', { name: 'Ver tudo em Análise ›' }).click()
  await expect(page.getByRole('heading', { name: 'Análise', exact: true })).toBeVisible()
  const m2 = page.getByRole('region', { name: 'Mês × média' })
  // Tudo (custo real): 80,00 + 100,00 pessoais + 385,01 da casa = 565,01; média (só outubro) = 1.000,00
  await page.getByRole('radio', { name: 'Tudo' }).click()
  await expect(m2).toContainText('R$ 565,01')
  await expect(m2).toContainText('Abaixo da média (R$ 1.000,00 em 1 mês)')
  // Meu: só os pessoais
  await page.getByRole('radio', { name: 'Meu' }).click()
  await expect(m2).toContainText('R$ 180,00')
  // Casa: total 770,01, sem mês anterior para comparar
  await page.getByRole('radio', { name: 'Casa' }).click()
  await expect(m2).toContainText('Custo da Casa em nov')
  await expect(m2).toContainText('R$ 770,01')
  await page.getByRole('radio', { name: 'Tudo' }).click()
  expect(await noHorizontalScroll(page)).toBe(true)
})
