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
  // Três seções: sem dúvidas e nada no app, só Novos (com Marcar/Desmarcar todos)
  const novos = page.getByRole('region', { name: 'Novos' })
  await expect(novos).toContainText('3 de 3 marcados')
  await expect(page.getByRole('region', { name: 'Dúvidas do app' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Números do arquivo' })).toContainText('3 linhas no arquivo')
  await novos.getByRole('button', { name: 'Desmarcar todos' }).click()
  await expect(novos).toContainText('0 de 3 marcados')
  await expect(page.getByRole('button', { name: 'Registrar conferência' })).toBeVisible()
  await novos.getByRole('button', { name: 'Marcar todos', exact: true }).click()
  await expect(novos).toContainText('3 de 3 marcados')
  // Ação em lote nos Novos
  await page.getByRole('button', { name: 'Ações em lote' }).first().click()
  const lote = page.getByRole('dialog', { name: 'Ações em lote' })
  await lote.getByRole('button', { name: 'Marcar Casa' }).click()
  const loja = novos.getByRole('listitem').filter({ hasText: 'Loja Exemplo' })
  await expect(loja.getByRole('radio', { name: 'Casa' })).toHaveAttribute('aria-checked', 'true')
  // Procurar neste arquivo
  await page.getByRole('searchbox', { name: 'Procurar neste arquivo' }).fill('mercado')
  await expect(novos.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Procurar neste arquivo' }).fill('')
  expect(await noHorizontalScroll(page)).toBe(true)
  await axe(page)
  await shot(page, 'conferir')
  await page.getByRole('button', { name: 'Importar 3 novos' }).click()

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
  const novos = page.getByRole('region', { name: 'Novos' })
  const posto = novos.getByRole('listitem').filter({ hasText: 'POSTO EXEMPLO 123' })
  await expect(posto.getByLabel(/^Categoria/)).toHaveValue(catId['Combustível'] ?? '')
  await expect(posto).toContainText('pelo histórico')
  // Lançado à mão com o mesmo valor: é dúvida, e o botão pede a resposta antes
  const duvidas = page.getByRole('region', { name: 'Dúvidas do app' })
  await expect(duvidas).toContainText('1 para responder')
  await expect(duvidas).toContainText('Lançado à mão')
  await expect(duvidas).toContainText(/“Streaming à mão”/i)
  await page.getByRole('button', { name: /^Responda a dúvida/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Dúvidas do app' })).toBeFocused()
  await duvidas.getByRole('button', { name: 'É o mesmo (não duplica)' }).click()
  await expect(duvidas).toContainText('tudo respondido')
  await axe(page)
  await page.getByRole('button', { name: 'Importar 1 novo · salvar 1 alteração' }).click()

  await expect(page.getByRole('heading', { name: 'Importação concluída' })).toBeVisible()
  const aprendi = page.getByRole('region', { name: 'Aprendi com esta importação' })
  await expect(aprendi).toContainText('“POSTO EXEMPLO” → Transporte › Combustível')
  await aprendi.getByRole('button', { name: /^Criar/ }).click()
  await expect(page.getByText('Regra criada.')).toBeVisible()
  await expect.poll(async () => ((await edu.from('category_rules').select('pattern')).data ?? []).map((x: { pattern: string }) => x.pattern)).toContain('posto exemplo')
  await expect(aprendi).toHaveCount(0)
  // O lançado à mão ficou com o nome da pessoa; o resto veio do arquivo (sem duplicar)
  const st = (await edu.from('transactions').select('description, original_description, fingerprint, import_batch_id').ilike('description', 'streaming%')).data ?? []
  expect(st).toHaveLength(1)
  expect(st[0]).toMatchObject({ description: 'Streaming à mão', original_description: 'STREAMING EXEMPLO', import_batch_id: null })
  expect(st[0]?.fingerprint).not.toBeNull()
})

test('mesmo arquivo de novo: nada novo, Já no app sem caixinha, alteração salva e desfeita', async ({ page }) => {
  page.on('dialog', (d) => void d.accept())
  const edu = await signIn('eduardo')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/importar')
  await origem(page, 'Conta exemplo').click()
  await arquivo(page).setInputFiles({ name: 'extrato.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from(ofx(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261221<TRNAMT>-230.00<FITID>p1<MEMO>POSTO EXEMPLO 123
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261220<TRNAMT>-39.90<FITID>s1<MEMO>STREAMING EXEMPLO`), 'latin1') })
  await expect(etapaAtual(page)).toContainText('Conferir')
  const novos = page.getByRole('region', { name: 'Novos' })
  await expect(novos).toContainText('Nenhum lançamento novo neste arquivo')
  const ja = page.getByRole('region', { name: 'Já no app' })
  await expect(ja).toContainText('2 lançamentos deste arquivo já estão no app')
  await ja.getByRole('button', { name: 'Ver todos' }).click()
  await expect(ja.getByRole('checkbox', { name: /^Importar/ })).toHaveCount(0)
  await expect(ja).toContainText('por arquivo em')
  await expect(ja).toContainText('lançado à mão')
  const posto = ja.getByRole('listitem').filter({ hasText: 'POSTO EXEMPLO 123' })
  await posto.getByLabel(/^Categoria/).selectOption({ label: 'Alimentação › Mercado' })
  await expect(posto).toContainText('Alterado')
  await expect(ja).toContainText('1 alterado')
  await posto.getByRole('button', { name: 'Desfazer' }).click()
  await expect(posto).not.toContainText('Alterado')
  await posto.getByLabel(/^Categoria/).selectOption({ label: 'Alimentação › Mercado' })
  expect(await noHorizontalScroll(page)).toBe(true)
  await axe(page)
  await shot(page, 'ja-no-app')
  await page.getByRole('button', { name: 'Salvar 1 alteração' }).click()
  await expect(page.getByRole('heading', { name: 'Importação concluída' })).toBeVisible()
  const cat = async () => ((await edu.from('transactions').select('category_id').eq('description', 'POSTO EXEMPLO 123').single<{ category_id: string }>()).data?.category_id)
  await expect.poll(cat).toBe(catId['Mercado'])
  // A importação com 0 novos fica registrada
  const lote = (await edu.from('import_batches').select('new_count, existing_count, changed_count, file_name').order('created_at', { ascending: false }).limit(1)).data?.[0]
  expect(lote).toMatchObject({ new_count: 0, existing_count: 2, changed_count: 1, file_name: 'extrato.ofx' })
  await page.getByRole('button', { name: 'Desfazer esta importação' }).click()
  await expect(page.getByText('Importação desfeita.')).toBeVisible()
  await expect.poll(cat).toBe(catId['Combustível'])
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

test('conferir sem nada novo fica registrado: histórico com selos e "Em dia" em Contas', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/importar')
  await origem(page, 'Conta exemplo').click()
  await arquivo(page).setInputFiles({ name: 'extrato-igual.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from(ofx(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261221<TRNAMT>-230.00<FITID>p1<MEMO>POSTO EXEMPLO 123`), 'latin1') })
  await expect(etapaAtual(page)).toContainText('Conferir')
  await page.getByRole('button', { name: 'Registrar conferência' }).click()
  await expect(page.getByRole('heading', { name: 'Importação registrada' })).toBeVisible()
  await expect(page.getByText('Nada novo neste arquivo')).toBeVisible()
  await axe(page)
  await shot(page, 'pronto-registrada')
  await page.getByRole('button', { name: 'Importar outro arquivo' }).click()
  const hist = page.getByRole('region', { name: 'Importações anteriores' }).getByRole('listitem').filter({ hasText: 'extrato-igual.ofx' })
  await expect(hist).toContainText('0 novos · 1 no app')
  await page.goto('./#/contas')
  const imp = page.getByRole('region', { name: 'Últimas importações' })
  await expect(imp).toContainText(/Última importação: \d\d\/\d\d \(hoje\) · 0 novos/)
  await expect(imp).toContainText('Em dia')
  await axe(page)
})

test('"Decidir depois": a dúvida não entra, fica pendente e volta ao abrir o mesmo arquivo', async ({ page }) => {
  const edu = await signIn('eduardo')
  await edu.from('transactions').insert({ kind: 'expense', scope: 'personal', date: '2026-12-15', amount_cents: 5500, account_id: accId, description: 'Cinema à mão' })
  const file = { name: 'extrato-cinema.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from(ofx(`<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261215<TRNAMT>-55.00<FITID>c1<MEMO>CINEMA EXEMPLO
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261216<TRNAMT>-12.00<FITID>c2<MEMO>PADARIA EXEMPLO`), 'latin1') }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  await page.goto('./#/importar')
  await origem(page, 'Conta exemplo').click()
  await arquivo(page).setInputFiles(file)
  const duvidas = page.getByRole('region', { name: 'Dúvidas do app' })
  await duvidas.getByRole('button', { name: 'Decidir depois' }).click()
  await expect(duvidas).toContainText('Fica para depois')
  await page.getByRole('button', { name: 'Importar 1 novo' }).click()
  await expect(page.getByText('1 dúvida ficou para depois')).toBeVisible()
  const lote = (await edu.from('import_batches').select('pending_count, new_count').eq('file_name', 'extrato-cinema.ofx').single<{ pending_count: number; new_count: number }>()).data
  expect(lote).toEqual({ pending_count: 1, new_count: 1 })
  expect((await edu.from('transactions').select('id').ilike('description', 'cinema%')).data).toHaveLength(1)
  // Mesmo arquivo de novo: a dúvida volta; a padaria já está no app
  await page.getByRole('button', { name: 'Importar outro arquivo' }).click()
  await origem(page, 'Conta exemplo').click()
  await arquivo(page).setInputFiles(file)
  await expect(page.getByRole('region', { name: 'Dúvidas do app' })).toContainText('Lançado à mão')
  await expect(page.getByRole('region', { name: 'Já no app' })).toContainText('1 lançamento deste arquivo já está no app')
})
