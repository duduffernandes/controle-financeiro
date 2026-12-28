// Gera os ícones PNG do app (PWA) a partir do leão em public/favicon.svg.
// Uso: node scripts/gerar-icones.mjs  (usa o Chromium do Playwright, sem rede)
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')
const out = (f) => new URL(`../public/${f}`, import.meta.url).pathname
const jobs = [
  // [arquivo, tamanho, fundo, margem]
  ['pwa-192.png', 192, '#EEF3FA', 0.08],
  ['pwa-512.png', 512, '#EEF3FA', 0.08],
  ['pwa-512-maskable.png', 512, '#1B5FD9', 0.2],
  ['apple-touch-icon.png', 180, '#EEF3FA', 0.1],
]
const browser = await chromium.launch()
for (const [file, size, bg, pad] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  const inner = Math.round(size * (1 - 2 * pad))
  await page.setContent(`<body style="margin:0;width:${size}px;height:${size}px;background:${bg};display:flex;align-items:center;justify-content:center">
    <div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`)
  await page.screenshot({ path: out(file) })
  await page.close()
}
await browser.close()
console.log('Ícones gerados.')
