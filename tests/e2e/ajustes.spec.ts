import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'

// Ajustes redesenhado: 6 abas, regras (sugestão, sobreposta, sem uso), mover subcategoria, avisos por tipo,
// ocultar valores ao abrir, lembrete de cópia e "Quem vê o quê". Tudo com dados fictícios.
async function login(page: Page, who: 'eduardo' | 'camila' = 'eduardo') {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS[who])
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/ajustes-${name}-${test.info().project.name}.png`, fullPage: true })
}
const wide = () => test.info().project.name === 'computador-1440'
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Seções de Ajustes' })

let catId: Record<string, string> = {}

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  const cats = (await edu.from('categories').select('id, name, parent_id')).data as { id: string; name: string; parent_id: string | null }[]
  catId = Object.fromEntries(cats.map((c) => [c.name, c.id]))
  const acc = await edu.from('accounts').insert({ institution: 'Banco exemplo', nickname: 'Conta', type: 'checking', reference_balance_cents: 100000, reference_date: '2026-01-01' }).select('id').single<{ id: string }>()
  const base = { kind: 'expense', scope: 'personal', amount_cents: 5000, account_id: acc.data?.id, card_id: null, needs_review: false }
  const r = await edu.from('transactions').insert([
    ...['2026-10-05', '2026-11-05', '2026-12-05'].map((date) => ({ ...base, date, description: 'MERCADO EXEMPLO BAIRRO', category_id: catId.Mercado })),
    { ...base, date: '2026-12-06', description: 'PADARIA EXEMPLO', category_id: catId['Padaria e lanches'] },
  ])
  expect(r.error).toBeNull()
  const rules = await edu.from('category_rules').insert([
    { pattern: 'posto', category_id: catId.Restaurantes },
    { pattern: 'posto exemplo', category_id: catId.Restaurantes },
  ])
  expect(rules.error).toBeNull()
  const old = await edu.from('category_rules').insert({ pattern: 'loja antiga', category_id: catId.Mercado, created_at: '2026-01-10T12:00:00Z', last_used_at: '2026-03-10T12:00:00Z', use_count: 4 })
  expect(old.error).toBeNull()
})

test('Regras › Revisar: criar a sugerida, juntar as sobrepostas e apagar a sem uso', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/ajustes?aba=regras')
  await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible()
  await expect(tabs(page).getByRole('button', { name: /Regras de importação.*\(3\)/ })).toBeVisible()
  const sug = page.getByRole('region', { name: 'Sugestões de regras · 1' })
  await expect(sug).toContainText('“MERCADO EXEMPLO BAIRRO” → Alimentação › Mercado')
  await expect(sug).toContainText('3 vezes')
  const pares = page.getByRole('region', { name: 'Regras sobrepostas · 1' })
  await expect(pares).toContainText('POSTO EXEMPLO')
  const semUso = page.getByRole('region', { name: 'Regras sem uso · 1' })
  await expect(semUso).toContainText('Último uso: 10/03/2026')
  expect(await noHorizontalScroll(page)).toBe(true)
  await shot(page, 'regras')

  await sug.getByRole('button', { name: /Criar regra/ }).click()
  await expect(page.getByText('Regra criada.')).toBeVisible()
  await pares.getByRole('button', { name: /Juntar/ }).click()
  await expect(page.getByText('Regras juntadas.')).toBeVisible()
  await semUso.getByRole('button', { name: 'Apagar a regra marcada' }).click()
  await expect(page.getByText('Nada para revisar: suas regras estão em ordem.')).toBeVisible()

  const edu = await signIn('eduardo')
  const left = ((await edu.from('category_rules').select('pattern')).data as { pattern: string }[]).map((x) => x.pattern).sort()
  expect(left).toEqual(['mercado exemplo bairro', 'posto'])

  await page.getByRole('navigation', { name: 'Partes das regras' }).getByRole('button', { name: 'Todas as regras (2)' }).click()
  await expect(page.getByRole('region', { name: 'Lista de regras' }).getByRole('listitem')).toHaveCount(2)
  await shot(page, 'regras-todas')
})

test('Categorias: mover subcategoria para outro grupo (os lançamentos vão junto)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/ajustes?aba=categorias')
  await page.getByRole('region', { name: 'Grupos e subcategorias' }).getByRole('button', { name: 'Editar grupo Alimentação' }).click()
  const editor = page.getByRole('region', { name: 'Editar grupo Alimentação' })
  await shot(page, 'categorias')
  await editor.getByRole('button', { name: 'Mover Padaria e lanches' }).click()
  const dlg = page.getByRole('dialog', { name: 'Mover “Padaria e lanches”' })
  await expect(dlg).toContainText('Hoje está em Alimentação')
  await expect(dlg.getByRole('radio', { name: /Alimentação \(atual\)/ })).toBeDisabled()
  await dlg.getByRole('radio', { name: 'Lazer e viagens' }).check()
  await expect(dlg).toContainText('Seu lançamento, as 0 regras e o orçamento de “Padaria e lanches” vão junto.')
  await shot(page, 'mover')
  await dlg.getByRole('button', { name: 'Mover para Lazer e viagens' }).click()
  await expect(page.getByText('Padaria e lanches agora está em Lazer e viagens.')).toBeVisible()

  const edu = await signIn('eduardo')
  const moved = (await edu.from('categories').select('parent_id').eq('id', catId['Padaria e lanches']).single<{ parent_id: string }>()).data
  expect(moved?.parent_id).toBe(catId['Lazer e viagens'])
  const tx = (await edu.from('transactions').select('category_id').eq('description', 'PADARIA EXEMPLO').single<{ category_id: string }>()).data
  expect(tx?.category_id).toBe(catId['Padaria e lanches'])
})

test('Aparência e avisos: desligar um tipo de aviso e ocultar valores ao abrir', async ({ page }) => {
  await login(page)
  await page.goto('./#/ajustes?aba=aparencia')
  // A chave é um checkbox invisível por cima do desenho; o estado muda logo depois de gravar
  await page.getByRole('switch', { name: /Lançamentos a revisar/ }).click({ force: true })
  await expect(page.getByRole('switch', { name: /Lançamentos a revisar/ })).not.toBeChecked()
  await page.getByRole('switch', { name: /Ocultar valores ao abrir/ }).check({ force: true })
  await shot(page, 'aparencia')
  const edu = await signIn('eduardo')
  await expect.poll(async () => ((await edu.from('user_preferences').select('muted_notices').single<{ muted_notices: string[] }>()).data?.muted_notices ?? [])).toContain('review')

  // Abre de novo: valores escondidos mesmo depois de mostrar
  await page.goto('./#/contas')
  await page.getByRole('button', { name: /Mostrar valores/ }).first().click()
  await page.reload()
  await expect(page.getByRole('button', { name: /Mostrar valores/ }).first()).toBeVisible()
  await page.goto('./#/ajustes?aba=aparencia')
  await page.getByRole('switch', { name: /Ocultar valores ao abrir/ }).click({ force: true })
  await expect(page.getByRole('switch', { name: /Ocultar valores ao abrir/ })).not.toBeChecked()
  await page.getByRole('switch', { name: /Lançamentos a revisar/ }).click({ force: true })
  await expect(page.getByRole('switch', { name: /Lançamentos a revisar/ })).toBeChecked()
})

test('Seus dados: lembrete de cópia some depois de baixar', async ({ page }) => {
  await login(page)
  await page.goto('./#/ajustes?aba=dados')
  await expect(page.getByText('Você ainda não baixou nenhuma cópia.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'O que está guardado' })).toContainText('Lançamentos4')
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Baixar cópia completa (JSON)' }).click()
  await dl
  await expect(page.getByText(/Última cópia: \d\d\/\d\d\/\d{4}/)).toBeVisible()
  await expect(page.getByText('Você ainda não baixou nenhuma cópia.')).toHaveCount(0)
  await shot(page, 'dados')
})

test('Segurança: Camila vê o que está liberado e não vê as permissões', async ({ page }) => {
  await login(page, 'camila')
  await page.goto('./#/ajustes?aba=seguranca')
  const quem = page.getByRole('region', { name: 'Quem vê o quê' })
  await expect(quem).toContainText('Eduardo vê: o que você marca como Casa')
  await expect(quem).toContainText('e também os seus dados pessoais, sem editar.')
  await expect(page.getByRole('heading', { name: 'Permissões entre os membros' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sair deste aparelho' })).toBeVisible()
  await shot(page, 'seguranca-camila')
  await page.goto('./#/ajustes')
  await expect(page.getByRole('region', { name: 'Sua casa' })).toContainText('Camila (você)')
  await shot(page, 'perfil')
})

test('letra Maior no celular: as 6 abas sem rolar de lado', async ({ page }) => {
  test.skip(wide(), 'só no celular')
  await page.addInitScript(() => localStorage.setItem('cf-prefs', JSON.stringify({ fontScale: 'maior' })))
  await login(page)
  for (const aba of ['', '?aba=aparencia', '?aba=seguranca', '?aba=categorias', '?aba=regras', '?aba=regras&regras=todas', '?aba=dados']) {
    await page.goto(`./#/ajustes${aba}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(await noHorizontalScroll(page), aba).toBe(true)
  }
})
