import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'

/** WCAG 2.1 AA automático (contraste, rótulos, nomes de botões, estrutura) nas telas principais, claro e escuro. */
const PAGES = ['', 'lancamentos', 'lancamentos?aba=categorias', 'novo', 'casa', 'casa?aba=lancamentos', 'casa?aba=acerto', 'casa?aba=receber', 'planejar', 'planejar?aba=orcamento', 'planejar?aba=contas', 'planejar?aba=parcelas', 'planejar?aba=metas', 'planejar?aba=entradas',
  'lancamentos?origem=conta', 'lancamentos?origem=cartoes', 'lancamentos?revisar=1', 'lancamentos?aba=recorrentes',
  'analise', 'analise?aba=categorias', 'analise?aba=evolucao', 'analise?aba=comparar', 'contas', 'contas?aba=cartoes', 'contas?aba=arquivados', 'importar', 'ajustes', 'ajustes?aba=aparencia', 'ajustes?aba=seguranca', 'ajustes?aba=categorias', 'ajustes?aba=regras', 'ajustes?aba=regras&regras=todas', 'ajustes?aba=importacao', 'ajustes?aba=dados']

async function audit(page: Page, label: string) {
  // Espera as animações de entrada (rise/grow/pop) terminarem: no meio delas as cores ainda estão apagadas
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity))
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const problems = r.violations.map((v) => `${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.html.slice(0, 120)} ${n.failureSummary ?? ''}`).join(' | ')}`)
  expect(problems).toEqual([])
}

test.beforeAll(async () => {
  await resetFixtures()
  const e = await signIn('eduardo')
  const acc = (await e.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 100000, reference_date: '2020-01-01' }).select('id').single<{ id: string }>()).data
  await e.from('transactions').insert([
    { kind: 'expense', scope: 'household', date: todayInSaoPaulo(), amount_cents: 5000, description: 'Mercado', account_id: acc?.id },
    { kind: 'expense', scope: 'personal', date: todayInSaoPaulo(), amount_cents: 2000, description: 'Café', account_id: acc?.id },
  ])
})

for (const theme of ['light', 'dark'] as const) {
  test(`acessibilidade das telas (${theme === 'light' ? 'claro' : 'escuro'})`, async ({ page }) => {
    // Passa por todas as telas num teste só: no CI (máquina mais lenta) 30 s não bastam
    test.setTimeout(180_000)
    await page.emulateMedia({ colorScheme: theme })
    await page.goto('./')
    await audit(page, 'entrar')
    await page.getByLabel('E-mail').fill(USERS.eduardo)
    await page.getByLabel('Senha').fill(PASSWORD)
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
    for (const p of PAGES) {
      await page.goto(`./#/${p}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await audit(page, p || 'inicio')
    }
  })
}
