import { expect, test, type Page } from '@playwright/test'
import { PASSWORD, USERS } from '../db/helpers'

async function login(page: Page) {
  await page.goto('./')
  await page.getByLabel('E-mail').fill(USERS.eduardo)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite),/ })).toBeVisible()
}

/** Extrato FICTÍCIO, com duas compras idênticas no mesmo dia. */
function ofx(tag: string) {
  return `OFXHEADER:100
DATA:OFXSGML
CHARSET:1252

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>0341<ACCTID>0<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260302<TRNAMT>-45.90<FITID>${tag}1<MEMO>PADARIA FICTICIA ${tag.toUpperCase()}
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260302<TRNAMT>-45.90<FITID>${tag}2<MEMO>PADARIA FICTICIA ${tag.toUpperCase()}
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260305<TRNAMT>1000.00<FITID>${tag}3<MEMO>SALARIO FICTICIO
</BANKTRANLIST>
<LEDGERBAL><BALAMT>1908.20<DTASOF>20260331</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>
`
}

test('importar OFX, reimportar sem duplicar e desfazer', async ({ page }, info) => {
  const tag = info.project.name.includes('390') ? 'cel' : 'pc'
  const accountName = `Importação ${tag}`
  const file = { name: 'extrato-ficticio.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from(ofx(tag), 'latin1') }
  page.on('dialog', (d) => void d.accept())

  await login(page)
  await page.goto('./#/contas')
  await page.getByRole('button', { name: '+ Nova conta' }).click()
  await page.getByLabel('Banco', { exact: true }).fill('Banco Fictício')
  await page.getByLabel('Apelido').fill(accountName)
  await page.getByLabel('Saldo em R$').fill('1.000,00')
  await page.getByLabel('Na data').fill('2026-02-28')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('heading', { name: accountName, exact: true })).toBeVisible()

  // Chega pela tela de lançamentos (no celular, pelo botão + da barra de baixo)
  await page.goto('./#/lancamentos')
  if (tag === 'pc') {
    await page.locator('#conteudo').getByRole('link', { name: 'Importar arquivo' }).click()
  } else {
    await page.emulateMedia({ reducedMotion: 'reduce' }) // o + pulsa de leve; sem movimento o clique é estável
    await page.getByRole('button', { name: /^Adicionar/ }).click()
    await page.getByRole('link', { name: 'Importar arquivo' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Importar arquivo' })).toBeVisible()
  await page.getByRole('radiogroup', { name: 'De onde é o arquivo?' }).getByRole('radio', { name: accountName }).click()
  await page.getByLabel('Escolher arquivo OFX, CSV, PDF ou Excel').setInputFiles(file)

  const resumo = page.getByRole('region', { name: /^Resumo/ })
  await expect(resumo).toContainText('Vão entrar3')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  // Conciliação: 1.000 + 1.000 - 91,80 = 1.908,20 bate com o banco
  await expect(page.getByText('O saldo final do arquivo (R$ 1.908,20) bate com o app depois da importação.')).toBeVisible()

  // Categoria na primeira padaria vale também para a segunda (mesmo estabelecimento)
  const rows = page.getByRole('listitem').filter({ hasText: `PADARIA FICTICIA ${tag.toUpperCase()}` })
  await expect(rows).toHaveCount(2)
  await rows.first().getByLabel('Categoria').selectOption({ label: 'Alimentação › Mercado' })
  await expect(rows.nth(1).getByLabel('Categoria')).toHaveValue(await rows.first().getByLabel('Categoria').inputValue())
  await rows.first().getByLabel(/Fazer sempre assim/).check()

  await page.getByRole('button', { name: 'Importar 3 lançamentos' }).click()
  await expect(page.getByRole('heading', { name: 'Importação concluída' })).toBeVisible()
  await expect(page.getByText(/3 lançamentos entraram em/)).toBeVisible()

  // Reimportar o mesmo arquivo: zero novos
  await page.getByRole('button', { name: 'Importar outro arquivo' }).click()
  await page.getByRole('radiogroup', { name: 'De onde é o arquivo?' }).getByRole('radio', { name: accountName }).click()
  await page.getByLabel('Escolher arquivo OFX, CSV, PDF ou Excel').setInputFiles(file)
  await expect(resumo).toContainText('Vão entrar0')
  await expect(resumo).toContainText('Já existiam3')
  await page.getByRole('button', { name: 'Cancelar' }).click()

  // A regra aparece em Ajustes
  await page.goto('./#/ajustes?aba=regras&regras=todas')
  await expect(page.getByRole('region', { name: 'Lista de regras' }).getByRole('listitem').filter({ hasText: new RegExp(`padaria ficticia ${tag}`, 'i') })).toHaveCount(1)

  // Desfazer a importação apaga os 3 lançamentos; importar de novo volta a ter 3 novos
  await page.goto('./#/importar')
  const hist = page.getByRole('listitem').filter({ hasText: accountName })
  await hist.getByRole('button', { name: 'Desfazer' }).click()
  await expect(page.getByText('Importação desfeita.')).toBeVisible()
  await expect(hist).toHaveCount(0)
  await page.getByRole('radiogroup', { name: 'De onde é o arquivo?' }).getByRole('radio', { name: accountName }).click()
  await page.getByLabel('Escolher arquivo OFX, CSV, PDF ou Excel').setInputFiles(file)
  await expect(resumo).toContainText('Vão entrar3')
  // E a regra salva já sugere Mercado nas padarias
  await expect(rows.first().getByLabel('Categoria')).not.toHaveValue('')
})
