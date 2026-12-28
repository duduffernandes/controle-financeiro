import { unzipSync } from 'fflate'

export type Cell = string | number | null

const decoder = new TextDecoder()

function unescapeXml(s: string): string {
  return s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_, e: string) => {
    const k = e.toLowerCase()
    if (k === 'lt') return '<'
    if (k === 'gt') return '>'
    if (k === 'quot') return '"'
    if (k === 'apos') return "'"
    if (k === 'amp') return '&'
    return String.fromCodePoint(k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10))
  })
}

/** Junta os pedaços <t> de um item de texto (texto com formatação vem em vários <r><t>). */
function textOf(xml: string): string {
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1] ?? '')).join('')
}

function colIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A'
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

/**
 * Lê a PRIMEIRA planilha de um .xlsx, só no aparelho: textos (compartilhados ou na célula), números e
 * vazios. Fórmulas valem pelo último valor salvo. Sem DOMParser, para rodar no navegador e nos testes.
 */
export function readXlsx(data: Uint8Array): Cell[][] {
  const files = unzipSync(data, { filter: (f) => f.name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name) })
  const sheetName = Object.keys(files).filter((n) => n.startsWith('xl/worksheets/')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))[0]
  const sheet = sheetName ? files[sheetName] : undefined
  if (!sheet) throw new Error('Planilha não encontrada')
  const sst = files['xl/sharedStrings.xml']
  const shared = sst ? [...decoder.decode(sst).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1] ?? '')) : []
  const grid: Cell[][] = []
  for (const row of decoder.decode(sheet).matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rIdx = Number(/\br="(\d+)"/.exec(row[1] ?? '')?.[1] ?? grid.length + 1) - 1
    const cells: Cell[] = []
    for (const c of (row[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1] ?? ''
      const inner = c[2] ?? ''
      const idx = colIndex(/\br="([A-Z]+\d*)"/.exec(attrs)?.[1] ?? 'A')
      const type = /\bt="(\w+)"/.exec(attrs)?.[1]
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1]
      let value: Cell = null
      if (type === 's' && v !== undefined) value = shared[Number(v)] ?? null
      else if (type === 'inlineStr') value = textOf(inner)
      else if (type === 'str' && v !== undefined) value = unescapeXml(v)
      else if (type === 'b' && v !== undefined) value = v === '1' ? 'TRUE' : 'FALSE'
      else if (v !== undefined && v !== '') value = Number(v)
      while (cells.length < idx) cells.push(null)
      cells[idx] = value
    }
    while (cells.length > 0 && cells[cells.length - 1] === null) cells.pop()
    while (grid.length < rIdx) grid.push([])
    grid[rIdx] = cells
  }
  return grid
}
