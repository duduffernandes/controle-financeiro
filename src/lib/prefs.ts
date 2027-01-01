import { clampWindow } from '../domain/homeView'
import { isCostView, type CostView } from '../domain/costView'
/** Preferências NÃO financeiras que sobrevivem ao "sair" (tema, ocultar valores). */
export const PREFS_KEY = 'cf-prefs'

export type Theme = 'system' | 'light' | 'dark'
export interface Prefs {
  theme: Theme
  hideValues: boolean
  /** Sempre abrir o app com os valores escondidos (Ajustes → Aparência) */
  hideOnOpen: boolean
  /** Meses usados nas médias do Início (1 a 12) */
  averageWindow: number
  /** Visão dos gastos: Meu (só pessoais), Casa ou Tudo (meu custo real) — veja `costView.ts` */
  averageView: CostView
  /** Tamanho da letra deste aparelho */
  fontScale: FontScale
  /** Última versão do app vista neste aparelho (aviso "App atualizado"); não é dado financeiro */
  seenVersion: string | null
}

export type FontScale = 'normal' | 'grande' | 'maior'
export const FONT_SCALES: readonly { id: FontScale; label: string; size: string }[] = [
  { id: 'normal', label: 'Normal', size: '' },
  { id: 'grande', label: 'Grande', size: '112.5%' },
  { id: 'maior', label: 'Maior', size: '125%' },
]

const defaults: Prefs = { theme: 'system', hideValues: false, hideOnOpen: false, averageWindow: 3, averageView: 'me', fontScale: 'normal', seenVersion: null }

export function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<Prefs>
    return {
      theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : 'system',
      hideValues: parsed.hideValues === true || parsed.hideOnOpen === true,
      hideOnOpen: parsed.hideOnOpen === true,
      averageWindow: clampWindow(parsed.averageWindow),
      averageView: isCostView(parsed.averageView) ? parsed.averageView : 'me',
      fontScale: FONT_SCALES.find((f) => f.id === parsed.fontScale)?.id ?? 'normal',
      seenVersion: typeof parsed.seenVersion === 'string' && parsed.seenVersion.length <= 40 ? parsed.seenVersion : null,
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

/** Aplica o tamanho da letra na raiz (rem): tudo cresce junto. */
export function applyFontScale(scale: FontScale): void {
  document.documentElement.style.fontSize = FONT_SCALES.find((f) => f.id === scale)?.size ?? ''
}
