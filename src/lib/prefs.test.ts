import { beforeEach, describe, expect, it } from 'vitest'
import { FONT_SCALES, applyFontScale, readPrefs, writePrefs, PREFS_KEY } from './prefs'

describe('tamanho da letra (por aparelho)', () => {
  beforeEach(() => localStorage.clear())
  it('começa em normal e ignora valor inválido', () => {
    expect(readPrefs().fontScale).toBe('normal')
    localStorage.setItem(PREFS_KEY, JSON.stringify({ fontScale: 'gigante' }))
    expect(readPrefs().fontScale).toBe('normal')
  })
  it('guarda e lê a escolha', () => {
    writePrefs({ ...readPrefs(), fontScale: 'maior' })
    expect(readPrefs().fontScale).toBe('maior')
  })
  it('aplica 100%, 112,5% e 125% na raiz', () => {
    applyFontScale('grande')
    expect(document.documentElement.style.fontSize).toBe('112.5%')
    applyFontScale('maior')
    expect(document.documentElement.style.fontSize).toBe('125%')
    applyFontScale('normal')
    expect(document.documentElement.style.fontSize).toBe('')
    expect(FONT_SCALES.map((f) => f.id)).toEqual(['normal', 'grande', 'maior'])
  })
})

describe('ocultar valores ao abrir', () => {
  beforeEach(() => localStorage.clear())
  it('com a opção ligada, o app sempre abre com os valores escondidos', () => {
    writePrefs({ ...readPrefs(), hideOnOpen: true, hideValues: false })
    expect(readPrefs().hideValues).toBe(true)
    expect(readPrefs().hideOnOpen).toBe(true)
  })
  it('desligada, abre como ficou da última vez', () => {
    writePrefs({ ...readPrefs(), hideOnOpen: false, hideValues: false })
    expect(readPrefs().hideValues).toBe(false)
  })
})
