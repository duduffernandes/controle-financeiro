import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

const BASE = '/controle-financeiro/'

/** Código do commit publicado (no CI vem de GITHUB_SHA; localmente, do git). Vazio se não houver git. */
function commitSha(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA
  try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return '' }
}

/** Política de segurança de conteúdo por meta tag (o GitHub Pages não permite cabeçalhos). */
function csp(supabaseUrl: string, dev: boolean): Plugin {
  const url = new URL(supabaseUrl)
  const ws = `${url.protocol === 'https:' ? 'wss' : 'ws'}://${url.host}`
  const directives = [
    "default-src 'self'",
    // Em desenvolvimento o Vite injeta scripts inline (recarga rápida). No site publicado, nunca.
    dev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${url.origin} ${ws} https://geocoding-api.open-meteo.com https://api.open-meteo.com${dev ? ' ws://localhost:* ws://127.0.0.1:*' : ''}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ]
  if (!dev && url.protocol === 'https:') directives.push('upgrade-insecure-requests')
  return {
    name: 'csp-meta',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html.replace(
          '<!--CSP-->',
          `<meta http-equiv="Content-Security-Policy" content="${directives.join('; ')}" />`,
        ),
    },
  }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const supabaseUrl = env.VITE_SUPABASE_URL
  if (!supabaseUrl) throw new Error('Defina VITE_SUPABASE_URL (veja .env.example).')

  return {
    base: BASE,
    plugins: [
      csp(supabaseUrl, command === 'serve'),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'script-defer',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Controle Financeiro Fernandes Wanderley',
          short_name: 'Finanças FW',
          description: 'Finanças do casal e da casa',
          lang: 'pt-BR',
          start_url: BASE,
          scope: BASE,
          display: 'standalone',
          background_color: '#eef3fa',
          theme_color: '#1b5fd9',
          icons: [
            { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'pwa-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Só os arquivos do app. Nenhuma resposta da API é guardada offline.
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
          navigateFallback: `${BASE}index.html`,
          runtimeCaching: [],
          cleanupOutdatedCaches: true,
          // Lembretes: mostra a notificação recebida e abre o app ao tocar (public/push-sw.js)
          importScripts: ['push-sw.js'],
        },
      }),
    ],
    // Versão do app (Ajustes → Versão): data do build + código do commit, ver src/domain/version.ts
    define: { __APP_SHA__: JSON.stringify(commitSha()), __APP_BUILT_AT__: JSON.stringify(new Date().toISOString()) },
    server: { host: '127.0.0.1', port: 5173, strictPort: true },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true },
    // Bibliotecas base (React, Supabase, Zod) ≈ 200 KB comprimidos; as telas carregam sob demanda.
    // Fontes nunca embutidas como data: (a CSP só aceita fonte do próprio site)
    build: { sourcemap: false, chunkSizeWarningLimit: 750, assetsInlineLimit: (file: string) => (/\.woff2?$/.test(file) ? false : undefined) },
  }
})
