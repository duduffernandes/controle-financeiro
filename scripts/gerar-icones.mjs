// Gera os PNG do ícone a partir dos SVG (rode: node scripts/gerar-icones.mjs). Usa o Chromium do Playwright.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const root = new URL('../', import.meta.url)
const svg = (f) => readFileSync(new URL(f, root), 'utf8')
const jobs = [
  ['public/favicon.svg', 'public/pwa-192.png', 192],
  ['public/favicon.svg', 'public/pwa-512.png', 512],
  ['scripts/icone-cheio.svg', 'public/apple-touch-icon.png', 180],
  ['scripts/icone-maskable.svg', 'public/pwa-512-maskable.png', 512],
]
const browser = await chromium.launch()
const page = await browser.newPage()
for (const [src, out, size] of jobs) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg(src)}`)
  await page.screenshot({ path: new URL(out, root).pathname, omitBackground: true })
}
await browser.close()
