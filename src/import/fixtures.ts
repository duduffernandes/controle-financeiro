/** Extratos 100% FICTÍCIOS para testes. Nenhum dado real. */
import { zipSync } from 'fflate'

export const OFX_SGML_BANK = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>20260331120000[-3:BRT]<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><TRNUID>1<STATUS><CODE>0<SEVERITY>INFO</STATUS>
<STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>0341<ACCTID>00000-0<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><DTSTART>20260301<DTEND>20260331
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260302<TRNAMT>-45.90<FITID>A001<MEMO>PADARIA EXEMPLO
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260305<TRNAMT>-45.90<FITID>A002<MEMO>PADARIA EXEMPLO
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260305<TRNAMT>5000.00<FITID>A003<MEMO>SALARIO EMPRESA FICTICIA
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260310<TRNAMT>-1234.56<FITID>A004<MEMO>PAGAMENTO FATURA CARTAO
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260310<TRNAMT>-89.90<FITID>A005<MEMO>LOJA X PARC 03/10
</BANKTRANLIST>
<LEDGERBAL><BALAMT>3584.74<DTASOF>20260331</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>
`

export const OFX_XML_CARD = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX>
  <CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>
    <CURDEF>BRL</CURDEF>
    <BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260303000000[-3:BRT]</DTPOSTED><TRNAMT>-32,50</TRNAMT><FITID>c1</FITID><MEMO>Café da Esquina</MEMO></STMTTRN>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260303000000[-3:BRT]</DTPOSTED><TRNAMT>-32,50</TRNAMT><FITID>c2</FITID><MEMO>Café da Esquina</MEMO></STMTTRN>
      <STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20260304000000[-3:BRT]</DTPOSTED><TRNAMT>500,00</TRNAMT><FITID>c3</FITID><MEMO>Pagamento recebido</MEMO></STMTTRN>
      <STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20260306000000[-3:BRT]</DTPOSTED><TRNAMT>12,00</TRNAMT><FITID>c4</FITID><MEMO>Estorno Café da Esquina</MEMO></STMTTRN>
    </BANKTRANLIST>
  </CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1>
</OFX>
`

export const OFX_CORRUPTED = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>2026XX02<TRNAMT>-10.00<FITID>z1<MEMO>DATA RUIM
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260302<TRNAMT>abc<FITID>z2<MEMO>VALOR RUIM
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260303<TRNAMT>-7.00<FITID>z3<MEMO>OK
`

export const CSV_SEMICOLON = `Data;Descrição;Valor
02/03/2026;"Mercado Bom; Preço";-120,35
02/03/2026;Farmácia Saúde;-35,00
05/03/2026;Transferência recebida;1.500,00
xx/03/2026;Linha ruim;-1,00
`

export const CSV_SPLIT = `Data,Histórico,Débito,Crédito
2026-03-01,Conta de luz,"150,20",
2026-03-02,Reembolso,,"40,00"
`

/** Fatura de cartão Itaú FICTÍCIA, já em linhas como sai de `toLines(…, 2)`. */
export const ITAU_FATURA_LINHAS = [
  'Titular FULANO DE TAL',
  'Postagem: 30/11/2026',
  'Vencimento: 07/12/2026',
  'Cartão 5555.XXXX.XXXX.1234',
  'L Lançamentos atuais 1.055,40',
  'Pagamentos efetuados',
  'DATA VALOR EM R$',
  '09/11 PAGAMENTO DEB AUTOMATIC -2.000,00',
  'P Total dos pagamentos -2.000,00',
  'Lançamentos: compras e saques',
  'FULANO DE TAL',
  'DATA ESTABELECIMENTO VALOR EM R$',
  '08/12 CURSO EXEMPLO 11/12 100,00',
  'educacao CIDADE',
  '31/10 LOJA EXEMPLO 01/04 200,40',
  'outros CIDADE',
  '20/11 MERCADO FICTICIO 800,00',
  'supermercado CIDADE',
  '21/11 ESTORNO LOJA -45,00',
  '22/11 PADARIA SEM VALOR',
  'Lançamentos no cartão 1.055,40',
  'L Total dos lançamentos atuais 1.055,40',
  'Compras parceladas - próximas faturas',
  'DATA ESTABELECIMENTO VALOR EM R$',
  '08/12 CURSO EXEMPLO 12/12 100,00',
  'Próxima fatura 100,00',
]

/** Extrato de conta corrente Itaú FICTÍCIO, em linhas como sai de `toLines(…, 1)` (mais novo primeiro). */
export const ITAU_EXTRATO_LINHAS = [
  'FULANO DE TAL agência: 0000 conta: 00000-0',
  'extrato conta corrente',
  'lançamentos',
  'data lançamentos valor (R$) saldo (R$)',
  '28/12/2026 PIX TRANSF FULANA 27/12 100,00',
  '23/12/2026 SALDO TOTAL DISPONÃVEL DIA 1.290,00',
  '23/12/2026 PIX QRS PADARIA X23/12 -10,00',
  '23/12/2026 REND PAGO APLIC AUT MAIS 0,05',
  '07/12/2026 SALDO TOTAL DISPONÃVEL DIA 1.299,95',
  '07/12/2026 FATURA CARTAO MASTER -700,05',
  '07/12/2026 REMUNERACAO/SALARIO 1.000,00',
  '31/10/2026 SALDO ANTERIOR 1.000,00',
  'posição consolidada',
  '(=) saldo total disponível 1.390,00',
]

/**
 * Monta um .xlsx FICTÍCIO (só a primeira planilha, com strings compartilhadas) para os testes do Excel.
 * Cada célula: string, número (datas como número serial do Excel) ou null.
 */
export function fakeXlsx(rows: (string | number | null)[][]): Uint8Array {
  const strings: string[] = []
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const col = (i: number) => String.fromCharCode(65 + i)
  const body = rows.map((r, ri) => `<row r="${String(ri + 1)}">${r.map((v, ci) => {
    const ref = `${col(ci)}${String(ri + 1)}`
    if (v === null) return `<c r="${ref}"/>`
    if (typeof v === 'number') return `<c r="${ref}"><v>${String(v)}</v></c>`
    strings.push(v)
    return `<c r="${ref}" t="s"><v>${String(strings.length - 1)}</v></c>`
  }).join('')}</row>`).join('')
  const enc = new TextEncoder()
  return zipSync({
    'xl/workbook.xml': enc.encode('<workbook/>'),
    'xl/sharedStrings.xml': enc.encode(`<sst>${strings.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`),
    'xl/worksheets/sheet1.xml': enc.encode(`<worksheet><sheetData>${body}</sheetData></worksheet>`),
  })
}

/** Fatura aberta do Itaú FICTÍCIA no mesmo desenho do Excel do banco. */
export const ITAU_XLSX_ROWS: (string | number | null)[][] = [
  [' '],
  [null, 'Nome', 'Fulano de Tal'],
  [null, 'Fatura Aberta - Janeiro/2027'],
  [null, 'Cartão', null, null, null, null, 'Valor (parcial)', null, 'Vencimento'],
  [null, 'Cartão Exemplo Visa - final 1234', null, null, null, null, 409.6, null, 46393],
  [null, 'Lançamentos'],
  [null, 'Data', 'Lançamento', 'Parcelamento', 'Valor', null, 'Titularidade', 'Nome', 'Tipo do cartão', 'Número do cartão'],
  [null, 46363, 'Pagamento Debito Automatico', null, -1000, null, 'Titular', 'Fulano', 'Físico', '****1234'],
  [null, 46379, 'Mercado Ficticiocidadebr', null, 300.25, null, 'Titular', 'Fulano', 'Físico', '****1234'],
  [null, 46245, 'Loja & Cia Exemplo', 'Parcela 5 de 12', 88.2, null, 'Titular', 'Fulano', 'Virtual', '****9999'],
  [null, 46380, 'Estorno Exemplo', null, -10, null, 'Titular', 'Fulano', 'Físico', '****1234'],
  [null, 46381, 'Padaria Exemplo', null, 31.15, null, 'Titular', 'Fulano', 'Físico', '****1234'],
  [null, null, null, 'Subtotal  '],
  [null, 'Importante saber'],
]
