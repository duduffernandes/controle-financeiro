import { describe, expect, it } from 'vitest'
import { authErrorMessage } from './authErrors'

describe('authErrorMessage', () => {
  it('não revela se o e-mail existe', () => {
    expect(authErrorMessage({ code: 'invalid_credentials' })).toBe('E-mail ou senha incorretos.')
  })
  it('limite de tentativas', () => {
    expect(authErrorMessage({ status: 429 })).toMatch(/Muitas tentativas/)
  })
  it('sem erro', () => expect(authErrorMessage(null)).toBeNull())
})
