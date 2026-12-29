/** Gera um PDF FICTÍCIO simples (texto em posições fixas, fonte Helvetica) para testar a leitura no app. */
export function fakePdf(pages: { x: number; y: number; str: string }[][]): Buffer {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  const objs: string[] = []
  const add = (body: string) => { objs.push(body); return objs.length }
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  const pagesId = objs.length + 1 + pages.length * 2
  const kids: number[] = []
  for (const items of pages) {
    const stream = items.map((i) => `BT /F1 9 Tf ${String(i.x)} ${String(i.y)} Td (${esc(i.str)}) Tj ET`).join('\n')
    const content = add(`<< /Length ${String(Buffer.byteLength(stream, 'latin1'))} >>\nstream\n${stream}\nendstream`)
    kids.push(add(`<< /Type /Page /Parent ${String(pagesId)} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${String(font)} 0 R >> >> /Contents ${String(content)} 0 R >>`))
  }
  add(`<< /Type /Pages /Kids [${kids.map((k) => `${String(k)} 0 R`).join(' ')}] /Count ${String(kids.length)} >>`)
  const catalog = add(`<< /Type /Catalog /Pages ${String(pagesId)} 0 R >>`)
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((body, i) => { offsets.push(Buffer.byteLength(out, 'latin1')); out += `${String(i + 1)} 0 obj\n${body}\nendobj\n` })
  const xref = Buffer.byteLength(out, 'latin1')
  out += `xref\n0 ${String(objs.length + 1)}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${String(objs.length + 1)} /Root ${String(catalog)} 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

/** Fatura de cartão no desenho do Itaú, FICTÍCIA: cabeçalho e duas colunas de lançamentos. */
export function fakeItauInvoicePdf(last4: string, limit?: string): Buffer {
  const left = (y: number, a: string, v: string) => [{ x: 133, y, str: a }, { x: 300, y, str: v }]
  return fakePdf([
    [
      { x: 60, y: 800, str: 'Vencimento: 07/12/2026' },
      { x: 60, y: 780, str: `Cartão 5555.XXXX.XXXX.${last4}` },
      { x: 133, y: 720, str: 'Pagamentos efetuados' },
      { x: 133, y: 708, str: 'DATA' }, { x: 289, y: 708, str: 'VALOR EM R$' },
      ...left(696, '09/11 PAGAMENTO DEB AUTOMATIC', '-2.000,00'),
      { x: 133, y: 660, str: 'Lançamentos: compras e saques' },
      { x: 133, y: 648, str: 'DATA' }, { x: 289, y: 648, str: 'VALOR EM R$' },
      ...left(636, '08/12 CURSO EXEMPLO 11/12', '100,00'),
      { x: 133, y: 626, str: 'educacao CIDADE' },
      ...left(614, '20/11 MERCADO FICTICIO', '800,00'),
      { x: 351, y: 660, str: 'Lançamentos: compras e saques' },
      { x: 351, y: 648, str: 'DATA' }, { x: 507, y: 648, str: 'VALOR EM R$' },
      { x: 351, y: 636, str: '22/11 PADARIA FICTICIA' }, { x: 520, y: 636, str: '155,40' },
      { x: 351, y: 600, str: 'Total dos lançamentos atuais' }, { x: 520, y: 600, str: '1.055,40' },
      { x: 351, y: 580, str: 'Compras parceladas - próximas faturas' },
      { x: 351, y: 568, str: '08/12 CURSO EXEMPLO 12/12' }, { x: 520, y: 568, str: '100,00' },
      ...(limit ? [{ x: 60, y: 760, str: 'Limite total de crédito:' }, { x: 60, y: 748, str: `R$ ${limit}` }] : []),
    ],
  ])
}
