import { describe, expect, it } from 'vitest'
import { clearLocalData } from './clearLocalData'
import { PREFS_KEY } from './prefs'

describe('clearLocalData', () => {
  it('apaga sessão e dados, mantendo só as preferências visuais', async () => {
    localStorage.setItem('cf-auth', 'token')
    localStorage.setItem('cf-auth-code-verifier', 'x')
    localStorage.setItem(PREFS_KEY, '{"theme":"dark"}')
    sessionStorage.setItem('qualquer', '1')
    await clearLocalData()
    expect(localStorage.getItem('cf-auth')).toBeNull()
    expect(localStorage.getItem('cf-auth-code-verifier')).toBeNull()
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.getItem(PREFS_KEY)).toBe('{"theme":"dark"}')
  })
})
