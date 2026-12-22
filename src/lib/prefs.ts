/** Preferências NÃO financeiras que sobrevivem ao "sair" (tema, ocultar valores). */
export const PREFS_KEY = 'cf-prefs'

export type Theme = 'system' | 'light' | 'dark'
export interface Prefs {
  theme: Theme
  hideValues: boolean
  /** Janela da média na tela inicial (meses) */
  averageWindow: 3 | 6 | 12
  /** Visão da média: meu custo real ou custo total da casa */
  averageView: 'me' | 'house'
}

const defaults: Prefs = { theme: 'system', hideValues: false, averageWindow: 3, averageView: 'me' }

export function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<Prefs>
    return {
      theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : 'system',
      hideValues: parsed.hideValues === true,
      averageWindow: parsed.averageWindow === 6 || parsed.averageWindow === 12 ? parsed.averageWindow : 3,
      averageView: parsed.averageView === 'house' ? 'house' : 'me',
    }
  } catch {
    return defaults
  }
}

export function writePrefs(prefs: Prefs): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
}

export function applyTheme(theme: Theme): void {
  const dark =
    theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}
