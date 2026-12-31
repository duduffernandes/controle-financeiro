/**
 * Imagem do resumo para mandar à pessoa ("A receber"). Desenhada em <canvas> NO APARELHO, nunca enviada a
 * servidor. Só título, data, nome limpo, valor, o que sobrou de antes e o total: nada de banco, cartão ou saldo.
 */
import { formatCents, type Cents } from '../../lib/money'
import type { ShareItem } from '../../domain/receivables'

export interface SummaryImage { title: string; items: readonly ShareItem[]; previous: Cents; total: Cents
  /** Texto ao lado do total (padrão "Total") */
  totalLabel?: string }

const W = 720
const PAD = 32
const TITLE_H = 76
const ROW_H = 44
const TOTAL_H = 72
const FONT = '"Plus Jakarta Sans", system-ui, sans-serif'
const INK = '#0f1b33'
const MUTED = '#5b6880'
const LINE = '#dfe6f1'
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

export function summaryHeight(d: SummaryImage): number {
  return PAD + TITLE_H + ROW_H * (d.items.length + (d.previous !== 0 ? 1 : 0)) + TOTAL_H + PAD
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

/** Desenha o resumo (a tela já deve ter o tamanho certo). Devolve a largura e a altura em pixels lógicos. */
export function drawSummary(ctx: CanvasRenderingContext2D, d: SummaryImage, scale: number): { width: number; height: number } {
  const height = summaryHeight(d)
  ctx.scale(scale, scale)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, height)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = INK
  ctx.font = `700 26px ${FONT}`
  ctx.fillText(fit(ctx, d.title, W - 2 * PAD), PAD, PAD + 28)
  let y = PAD + TITLE_H
  const row = (left: string | null, label: string, value: string) => {
    const mid = y + ROW_H / 2
    ctx.textAlign = 'left'
    ctx.font = `500 18px ${FONT}`
    if (left !== null) { ctx.fillStyle = MUTED; ctx.fillText(left, PAD, mid) }
    ctx.fillStyle = INK
    ctx.font = `500 20px ${FONT}`
    ctx.fillText(fit(ctx, label, W - 2 * PAD - 80 - 160), PAD + (left !== null ? 80 : 0), mid)
    ctx.textAlign = 'right'
    ctx.font = `700 20px ${FONT}`
    ctx.fillText(value, W - PAD, mid)
    ctx.strokeStyle = LINE
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(PAD, y + ROW_H); ctx.lineTo(W - PAD, y + ROW_H); ctx.stroke()
    y += ROW_H
  }
  for (const i of d.items) row(i.date ? ddmm(i.date) : null, i.label, formatCents(i.cents))
  if (d.previous !== 0) row(null, d.previous > 0 ? 'Sobrou de antes' : 'Crédito de antes', formatCents(Math.abs(d.previous)))
  const mid = y + TOTAL_H / 2 + 6
  ctx.textAlign = 'left'
  ctx.fillStyle = INK
  ctx.font = `700 24px ${FONT}`
  ctx.fillText(fit(ctx, d.totalLabel ?? 'Total', W - 2 * PAD - 220), PAD, mid)
  ctx.textAlign = 'right'
  ctx.font = `800 30px ${FONT}`
  ctx.fillText(formatCents(d.total), W - PAD, mid)
  return { width: W, height }
}

/** Gera o PNG e abre o compartilhar do sistema; sem ele, baixa o arquivo. */
export async function shareSummary(d: SummaryImage, fileName: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  await document.fonts?.ready
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = summaryHeight(d) * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Sem suporte a imagem neste aparelho.')
  drawSummary(ctx, d, scale)
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('Não foi possível gerar a imagem.')
  const file = new File([blob], fileName, { type: 'image/png' })
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: d.title })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}
