import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'
import { todayInSaoPaulo } from '../../src/lib/dates'

// Layout novo do celular: barra com nomes, painéis deslizantes, tela Análise e Lançamentos mais compacto
async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

async function seed() {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const acc = await edu.from('accounts').insert({ institution: 'Banco Fictício', nickname: 'Corrente', type: 'checking', reference_balance_cents: 200000, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const today = todayInSaoPaulo()
  await edu.from('transactions').insert([
    ...Array.from({ length: 14 }, (_, i) => ({ kind: 'expense', scope: 'personal', date: today, amount_cents: 1000 + i, account_id: acc.data?.id, description: `Compra fictícia ${i + 1}`, needs_review: false })),
    { kind: 'expense', scope: 'personal', date: today, amount_cents: 2500, account_id: acc.data?.id, description: 'Loja Sem Categoria', needs_review: true },
  ])
}

// Os testes seguintes (fase2…) esperam o banco sem estes lançamentos
test.afterAll(async () => { await resetFixtures() })

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

test('barra de baixo com nomes, Análise no lugar de Economizar; some ao rolar para baixo e volta ao subir', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-390', 'só no celular')
  await seed()
  await login(page)
  const bar = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true })
  for (const name of ['Início', 'Análise', 'Lançamentos', 'Planejamento', 'Casa']) await expect(bar.getByRole('link', { name })).toBeVisible()
  await expect(bar.getByRole('link', { name: 'Economizar' })).toHaveCount(0)
  await expect(bar.getByText('Planos', { exact: true })).toBeVisible()

  // Tocar na barra deixa o foco no link (Android): mesmo assim ela some ao rolar
  await bar.getByRole('link', { name: 'Lançamentos' }).click()
  await expect(page.getByText('Compra fictícia 14')).toBeVisible()
  const barBottom = async () => (await bar.boundingBox())?.y ?? 0
  const visibleY = await barBottom()
  await page.mouse.move(200, 400)
  await page.mouse.wheel(0, 600)
  await expect.poll(barBottom).toBeGreaterThan(visibleY + 20)
  await page.mouse.wheel(0, -200)
  await expect.poll(barBottom).toBeLessThanOrEqual(visibleY + 1)

  await bar.getByRole('link', { name: 'Análise' }).click()
  await expect(page.getByRole('heading', { name: 'Análise', exact: true })).toBeVisible()
  expect(await noHorizontalScroll(page)).toBe(true)
})

test('Início: painéis deslizantes com nomes; cada caixa ocupa a largura toda no celular', async ({ page }, info) => {
  await seed()
  await login(page)
  const p1 = page.getByRole('region', { name: 'Saldo e fluxo do mês' })
  await expect(p1.getByRole('group', { name: '1 de 2: Saldo' })).toBeVisible()
  const chips = p1.getByRole('group', { name: /^Ir para um item/ })
  if (info.project.name === 'celular-390') {
    await expect(chips.getByRole('button', { name: 'Saldo' })).toHaveAttribute('aria-current', 'true')
    const slide = await p1.getByRole('group', { name: '1 de 2: Saldo' }).boundingBox()
    expect(slide?.width).toBeGreaterThan(340) // a caixa ocupa a largura toda: a próxima só aparece ao deslizar
    await chips.getByRole('button', { name: 'Fluxo do mês' }).click()
    await expect(chips.getByRole('button', { name: 'Fluxo do mês' })).toHaveAttribute('aria-current', 'true')
    await expect.poll(async () => (await p1.getByRole('group', { name: '2 de 2: Fluxo do mês' }).boundingBox())?.x ?? 999).toBeLessThan(30)
  } else {
    await expect(chips).toBeHidden() // no computador os dois cabem lado a lado
  }
  const p2 = page.getByRole('region', { name: 'Gráficos da análise rápida' })
  await expect(p2.getByRole('group', { name: /de 4:/ })).toHaveCount(4)
  await expect(p2.getByRole('group', { name: '4 de 4: Categorias' })).toBeAttached()
  await expect(page.getByRole('region', { name: 'Meta mais próxima' })).toHaveCount(0)
  expect(await noHorizontalScroll(page)).toBe(true)
})

test('Personalizar: esconder "Saldo nas contas" deixa só o previsto', async ({ page }) => {
  await seed()
  await login(page)
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toBeVisible()
  await page.getByRole('button', { name: 'Personalizar o Início' }).click()
  const dlg = page.getByRole('dialog', { name: 'Personalizar o Início' })
  await dlg.getByRole('checkbox', { name: 'Saldo nas contas' }).click()
  await dlg.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: /^Previsto para \d\d\/\d\d$/ })).toBeVisible()
  await page.getByRole('button', { name: 'Personalizar o Início' }).click()
  await page.getByRole('button', { name: 'Restaurar padrão' }).click()
  await page.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.getByRole('region', { name: 'Saldo na conta' })).toBeVisible()
})

test('computador: ir para o último gráfico não corta o que está ao lado', async ({ page }, info) => {
  test.skip(info.project.name !== 'computador-1440', 'só no computador')
  await seed()
  await login(page)
  const p2 = page.getByRole('region', { name: 'Gráficos da análise rápida' })
  await p2.getByRole('group', { name: /^Ir para um item/ }).getByRole('button', { name: 'Categorias' }).click()
  await expect(p2.getByRole('group', { name: /^Ir para um item/ }).getByRole('button', { name: 'Pra onde foi' })).toHaveAttribute('aria-current', 'true')
  await expect(p2.getByRole('group', { name: /^Ir para um item/ }).getByRole('button', { name: 'Categorias' })).toHaveAttribute('aria-current', 'true')
  // Já no fim: a seta › fica desligada (antes, ela marcava o último e cortava o penúltimo)
  await expect(p2.getByRole('button', { name: /^Próximo em/ })).toBeDisabled()
  const scroller = p2.locator('> div').first()
  for (const n of ['3 de 4: Pra onde foi', '4 de 4: Categorias']) {
    await expect.poll(async () => {
      const [b, c] = [await p2.getByRole('group', { name: n }).boundingBox(), await scroller.boundingBox()]
      return (b?.y ?? 0) + (b?.height ?? 0) <= (c?.y ?? 0) + (c?.height ?? 0) + 1
    }).toBe(true)
  }
})

test('Lançamentos: ícones Transações/Categorias, aviso "a revisar", filtros fixos e deslizar para o lado', async ({ page }, info) => {
  await seed()
  await login(page)
  await page.goto('./#/lancamentos')
  const como = page.getByRole('radiogroup', { name: 'Ver lançamentos como' })
  await expect(como.getByRole('radio', { name: 'Transações' })).toHaveAttribute('aria-checked', 'true')

  await page.getByRole('button', { name: /1 lançamento a revisar/ }).click()
  await expect(page).toHaveURL(/revisar=1/)
  await page.getByRole('button', { name: /Voltar ao mês/ }).click()

  // Filtros ficam no topo ao rolar
  await page.mouse.move(380, 500)
  await page.mouse.wheel(0, 900)
  await expect.poll(async () => (await page.getByRole('radiogroup', { name: 'Origem' }).boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(0)
  await expect.poll(async () => (await page.getByRole('radiogroup', { name: 'Origem' }).boundingBox())?.y ?? 999).toBeLessThan(140)

  if (info.project.name === 'celular-390') {
    // Deslizar o lançamento para a esquerda mostra "Casa" e "Já revisei"
    const row = page.getByRole('link', { name: /Loja Sem Categoria/ })
    await row.scrollIntoViewIfNeeded()
    const box = await row.boundingBox()
    if (!box) throw new Error('sem linha')
    const y = box.y + box.height / 2
    const ev = { pointerType: 'touch', isPrimary: true, pointerId: 1, clientY: y }
    await row.dispatchEvent('pointerdown', { ...ev, clientX: box.x + box.width - 20 })
    await row.dispatchEvent('pointermove', { ...ev, clientX: box.x + box.width - 80 })
    await row.dispatchEvent('pointermove', { ...ev, clientX: box.x + box.width - 160 })
    await row.dispatchEvent('pointerup', { ...ev, clientX: box.x + box.width - 160 })
    const revisei = page.getByRole('button', { name: 'Já revisei: Loja Sem Categoria' })
    await expect(revisei).toBeVisible()
    await revisei.click()
    await expect(page.getByText('Marcado como revisado (1).')).toBeVisible()
    await expect(page.getByRole('button', { name: /a revisar/ })).toHaveCount(0)
  }

  await como.getByRole('radio', { name: 'Categorias' }).click()
  await expect(page).toHaveURL(/aba=categorias/)
  // O "…" fica na mesma linha do mês (não sozinho embaixo)
  const [mes, mais] = [await page.getByRole('button', { name: 'Mês anterior' }).first().boundingBox(), await page.getByRole('button', { name: /^Mais opções/ }).boundingBox()]
  expect(Math.abs((mes?.y ?? 0) - (mais?.y ?? 999))).toBeLessThan(12)
  expect(await noHorizontalScroll(page)).toBe(true)
})

test('letra grande (125%) e Ajustes: nada sai da tela para o lado', async ({ page }) => {
  await seed()
  await login(page)
  for (const path of ['', 'lancamentos', 'planejar', 'analise', 'casa', 'ajustes']) {
    await page.goto(`./#/${path}`)
    await page.evaluate(() => { document.documentElement.style.fontSize = '125%' })
    await expect(page.locator('h1').first()).toBeVisible()
    await page.waitForTimeout(300)
    expect(await noHorizontalScroll(page), `/${path} com letra grande`).toBe(true)
  }
})
