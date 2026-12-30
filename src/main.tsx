import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from './auth/AuthProvider'
import { App } from './App'
import { applyFontScale, applyTheme, readPrefs } from './lib/prefs'
import { PrefsProvider } from './lib/PrefsContext'
import { ToastProvider } from './components/Toast'
import '@fontsource-variable/plus-jakarta-sans'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Elemento #root não encontrado')

// Proteção contra o app ser exibido dentro de outro site (o Pages não envia cabeçalhos para isso).
if (window.top !== window.self) {
  root.textContent = 'Por segurança, este app não pode ser aberto dentro de outra página.'
} else {
  applyTheme(readPrefs().theme)
  applyFontScale(readPrefs().fontScale)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true, gcTime: 5 * 60_000 } },
  })
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <PrefsProvider>
          <ToastProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </ToastProvider>
        </PrefsProvider>
      </QueryClientProvider>
    </StrictMode>,
  )
}
