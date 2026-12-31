import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS, resetFixtures, signIn } from '../db/helpers'

// Importar arquivo redesenhado: Arquivo → Colunas (só CSV) → Conferir → Pronto. Arquivos e lançamentos FICTÍCIOS.
async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}
async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity))
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(' | ')}`)).toEqual([])
}
const noHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/importar-${name}-${test.info().project.name}.png`, fullPage: true })
}
const origem = (page: Page, name: string) => page.getByRole('radiogroup', { name: 'De onde é o arquivo?' }).getByRole('radio', { name })
const etapaAtual = (page: Page) => page.getByRole('list', { name: 'Etapas da importação' }).locator('[aria-current="step"]')
const arquivo = (page: Page) => page.getByLabel('Escolher arquivo OFX, CSV, PDF ou Excel')

const CSV = `Data;Descrição;Valor;Saldo;Doc
27/12/2026;MERCADO EXEMPLO;-142,50;4.250,00;DOC123
26/12/2026;PIX RECEBIDO EXEMPLO;150,00;4.392,50;DOC124
25/12/2026;LOJA EXEMPLO;-89,00;4.242,50;DOC125
`
const ofx = (lines: string) => `OFXHEADER:100
DATA:OFXSGML
CHARSET:1252

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>0001<ACCTID>0<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
${lines}
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>
`
let catId: Record<string, string> = {}
let accId = ''

test.describe.configure({ mode: 'serial' })
test.beforeAll(async () => {
  await resetFixtures()
  const edu = await signIn('eduardo')
  catId = Object.fromEntries(((await edu.from('categories').select('id, name')).data as { id: string; name: string }[]).map((c) => [c.name, c.id]))
  const acc = await edu.from('accounts').insert({ institution: 'Banco exemplo', nickname: 'Conta exemplo', type: 'checking', reference_balance_cents: 100000, reference_date: '2026-01-01' })
    .select('id').single<{ id: string }>()
  accId = acc.data?.id ?? ''
  await edu.from('cards').insert({ institution: 'Banco exemplo', nickname: 'Cartão exemplo', last4: '9001', closing_day: 20, due_day: 28, payment_account_id: accId })
  // Já houve um extrato há 20 dias: a conta aparece em "Para importar"
  const old = new Date(Date.now() - 20 * 86_400_000).toISOString()
  const b = await edu.from('import_batches').insert({ account_id: accId, format: 'ofx', row_count: 0, created_at: old })
  expect(b.error).toBeNull()
  // Três idas ao mesmo posto, sempre em Combustível: vira sugestão de regra ao importar outra
  const base = { kind: 'expense', scope: 'personal', amount_cents: 20000, account_id: accId, category_id: catId['Combustível'], needs_review: false }
  const r = await edu.from('transactions').insert(['2026-09-10', '2026-10-10', '2026-11-10'].map((date) => ({ ...base, date, description: 'POSTO EXEMPLO' })))
  expect(r.error).toBeNull()
})

test('CSV: arquivo antes da origem, colunas com prévia, conferir e desfazer no Pronto', async ({ page }) => {
  page.on('dialog', (d) => void d.accept())
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/importar')
  await expect(etapaAtual(page)).toContainText('Arquivo')
  await expect(origem(page, 'Conta exemplo')).toHaveAccessibleDescription(/último extrato \d\d\/\d\d · 20 dias/)
  await expect(page.getByRole('region', { name: 'Para importar' })).toContainText('Conta exemplo: 20 dias sem extrato')
  expect(await noHorizontalScroll(page)).toBe(true)
  await axe(page)
  await shot(page, 'arquivo')

  // O arquivo chega antes de dizer de onde é: espera a escolha
  await arquivo(page).setInputFiles({ name: 'extrato-exemplo.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV, 'utf8') })
  await expect(page.getByRole('status')).toContainText('“extrato-exemplo.csv” está pronto: agora diga de onde ele é.')
  await origem(page, 'Conta exemplo').click()

  await expect(etapaAtual(page)).toContainText('Colunas')
  const prev = page.getByRole('region', { name: 'Como vai ficar' })
  await expect(prev).toContainText('MERCADO EXEMPLO')
  await expect(prev).toContainText('3 linhas lidas')
  await page.getByLabel('O que é a coluna C').selectOption('skip')
  await expect(prev).toContainText('Falta escolher a coluna de Valor.')
  await expect(page.getByRole('button', { name: 'Continuar ›' })).toBeDisabled()
  await page.getByLabel('O que é a coluna C').selectOption('amount')
  expect(await noHorizontalScroll(page)).toBe(true)
  await axe(page)
  await shot(page, 'colunas')
  await page.getByRole('button', { name: 'Continuar ›' }).click()

  await expect(etapaAtual(page)).toContainText('Conferir')
  const resumo = page.getByRole('region', { name: /^Resumo/ })
  await expect(resumo).toContainText('Vão entrar3')
  // Filtro "Sem categoria" e ação em lote nos mostrados
  const filtros = page.getByRole('radiogroup', { name: 'Mostrar' })
  await filtros.getByRole('radio', { name: /^Sem categoria/ }).click()
  const lista = page.getByRole('region', { name: 'Lançamentos do arquivo' })
  const semCat = await lista.getByRole('listitem').count()
  expect(semCat).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Ações em lote' }).click()
  const lote = page.getByRole('dialog', { name: 'Ações em lote' })
  await lote.getByRole('button', { name: 'Marcar Casa' }).click()
  await filtros.getByRole('radio', { name: /^Todos/ }).click()
  const loja = lista.getByRole('listitem').filter({ hasText: 'LOJA EXEMPLO' })
  await expect(loja.getByRole('radio', { name: 'Casa' })).toHaveAttribute('aria-checked', 'true')
  expect(await noHorizontalScroll(page)).toBe(true)
  await axe(page)
  await shot(page, 'conferir')
  await page.getByRole('button', { name: 'Importar 3 lançamentos' }).click()

  await expect(page.getByRole('heading', { name: 'Importação concluída' })).toBeVisible()
  await expect(etapaAtual(page)).toContainText('Pronto')
  await expect(page.getByText(/3 lançamentos entraram em Conta exemplo/)).toBeVisible()
  await expect(page.getByRole('link', { name: /^Revisar os \d+ sem categoria/ })).toBeVisible()
  await axe(page)
  await shot(page, 'pronto')
  await page.getByRole('button', { name: 'Desfazer esta importação' }).click()
  await expect(page.getByText('Importação desfeita.')).toBeVisible()
  await expect(etapaAtual(page)).toContainText('Arquivo')
  const edu = await signIn('eduardo')
  expect((await edu.from('transactions').select('id').like('description', '%EXEMPLO%').neq('description', 'POSTO EXEMPLO')).data).toHaveLength(0)
})

test('OFX: pula Colunas, repetido "Só conferir" e "Aprendi com esta importação" cria a regra', async ({ page }) => {
  const edu = await signIn('eduardo')
  // Lançado à mão antes: o extrato traz o mesmo gasto
  await edu.from('transactions').insert({ kind: 'expense', scope: 'personal', date: '2026-12-20', amount_cents: 3990, account_id: accId, description: 'Streaming à mão' })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/importar')
  await origem(page, 'Conta exemplo').click()
  await arquivo(page).setInputFiles({ name: 'extrato.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from(ofx(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261221<TRNAMT>-230.00<FITID>p1<MEMO>POSTO EXEMPLO 123
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261220<TRNAMT>-39.90<FITID>s1<MEMO>STREAMING EXEMPLO`), 'latin1') })
  await expect(etapaAtual(page)).toContainText('Conferir')
  await expect(page.getByRole('list', { name: 'Etapas da importação' })).toContainText('pulou')
  const lista = page.getByRole('region', { name: 'Lançamentos do arquivo' })
  const posto = lista.getByRole('listitem').filter({ hasText: 'POSTO EXEMPLO 123' })
  await expect(posto.getByLabel('Categoria')).toHaveValue(catId['Combustível'] ?? '')
  const stream = lista.getByRole('listitem').filter({ hasText: 'STREAMING EXEMPLO' })
  await expect(stream).toContainText('Parece repetido')
  await expect(stream.getByLabel('O que fazer')).toHaveValue('link')
  await page.getByRole('button', { name: 'Importar 1 lançamento e conferir 1' }).click()

  await expect(page.getByRole('heading', { name: 'Importação concluída' })).toBeVisible()
  const aprendi = page.getByRole('region', { name: 'Aprendi com esta importação' })
  await expect(aprendi).toContainText('“POSTO EXEMPLO” → Transporte › Combustível')
  await aprendi.getByRole('button', { name: /^Criar/ }).click()
  await expect(page.getByText('Regra criada.')).toBeVisible()
  await expect.poll(async () => ((await edu.from('category_rules').select('pattern')).data ?? []).map((x: { pattern: string }) => x.pattern)).toContain('posto exemplo')
  await expect(aprendi).toHaveCount(0)
})

test('fatura em CSV do cartão: o final do cartão não confere, então ela espera a origem certa', async ({ page }) => {
  await login(page)
  await page.goto('./#/importar')
  await expect(origem(page, 'Cartão exemplo')).toHaveAccessibleDescription(/^fatura fecha \d\d\/\d\d$/)
  await origem(page, 'Cartão exemplo').click()
  await arquivo(page).setInputFiles({ name: 'fatura.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV, 'utf8') })
  // Cartão: o sinal já vem invertido (compras positivas na fatura)
  await expect(etapaAtual(page)).toContainText('Colunas')
  await expect(page.getByRole('region', { name: 'Ajustes do arquivo' })).toContainText(test.info().project.name === 'computador-1440' ? '' : 'sinal invertido')
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(etapaAtual(page)).toContainText('Arquivo')
})
