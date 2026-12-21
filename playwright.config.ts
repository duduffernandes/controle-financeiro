import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  globalSetup: './tests/e2e/global-setup.ts',
  use: { baseURL: 'http://127.0.0.1:4173/controle-financeiro/', trace: 'off', locale: 'pt-BR' },
  projects: [
    { name: 'celular-390', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } } },
    { name: 'computador-1440', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    // Build apontando para o Supabase LOCAL (chave pública padrão do ambiente local).
    command: 'npm run build -- --mode e2e && npm run preview',
    url: 'http://127.0.0.1:4173/controle-financeiro/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
