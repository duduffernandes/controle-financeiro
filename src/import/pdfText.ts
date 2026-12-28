/**
 * Texto de um PDF, lido SÓ no aparelho. O arquivo e a senha ficam em memória e somem ao sair da tela.
 * pdf.js é carregado sob demanda; o worker vem do próprio site (CSP `worker-src 'self'`).
 */

export interface PdfItem { x: number; y: number; str: string }
export interface PdfPage { width: number; items: PdfItem[] }

export class PdfPasswordError extends Error {
  readonly wrongPassword: boolean
  constructor(wrongPassword: boolean) {
    super(wrongPassword ? 'Senha incorreta' : 'PDF com senha')
    this.wrongPassword = wrongPassword
  }
}

export async function pdfItems(data: Uint8Array, password?: string): Promise<PdfPage[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false, ...(password ? { password } : {}) })
  try {
    const doc = await task.promise
    const pages: PdfPage[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      const items: PdfItem[] = []
      for (const it of content.items) {
        if (!('str' in it) || !it.str.trim()) continue
        items.push({ x: it.transform[4] as number, y: it.transform[5] as number, str: it.str })
      }
      pages.push({ width: page.getViewport({ scale: 1 }).width, items })
    }
    await task.destroy()
    return pages
  } catch (e) {
    if (e instanceof Error && e.name === 'PasswordException') throw new PdfPasswordError(Boolean(password))
    throw e
  }
}

/**
 * Onde começa a coluna da direita: no cabeçalho "DATA" da direita, quando a página tem um; senão a 58%
 * da largura (os valores da coluna da esquerda ficam alinhados um pouco depois do meio da página).
 */
export function columnSplit(page: PdfPage): number {
  const heads = page.items.filter((i) => /^DATA\b/.test(i.str.trim()) && i.x > page.width * 0.4).map((i) => i.x)
  return heads.length > 0 ? Math.min(...heads) - 8 : page.width * 0.58
}

/**
 * Junta os pedaços de texto em linhas: mesma altura (±2) vira uma linha, da esquerda para a direita,
 * de cima para baixo. Com 2 colunas, lê toda a coluna da esquerda antes da direita (faturas do Itaú).
 */
export function toLines(pages: PdfPage[], columns: 1 | 2): string[] {
  const out: string[] = []
  for (const page of pages) {
    const split = columnSplit(page)
    const groups = columns === 1 ? [page.items] : [page.items.filter((i) => i.x < split), page.items.filter((i) => i.x >= split)]
    for (const items of groups) {
      const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x)
      const lines: PdfItem[][] = []
      for (const it of sorted) {
        const last = lines[lines.length - 1]
        const ref = last?.[0]
        if (last && ref && Math.abs(ref.y - it.y) <= 2) last.push(it)
        else lines.push([it])
      }
      for (const l of lines) {
        const text = l.sort((a, b) => a.x - b.x).map((i) => i.str.trim()).join(' ').replace(/\s+/g, ' ').trim()
        if (text) out.push(text)
      }
    }
  }
  return out
}
