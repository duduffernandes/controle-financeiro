/** Traduz erros do Supabase Auth para mensagens simples, sem revelar se o e-mail existe. */
export function authErrorMessage(error: { message?: string | undefined; code?: string | undefined; status?: number | undefined } | null): string | null {
  if (!error) return null
  const code = error.code ?? ''
  const msg = (error.message ?? '').toLowerCase()
  if (code === 'invalid_credentials' || msg.includes('invalid login')) return 'E-mail ou senha incorretos.'
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || error.status === 429)
    return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'
  if (code === 'weak_password' || msg.includes('password should'))
    return 'Senha fraca. Use pelo menos 12 caracteres, com letras maiúsculas, minúsculas e números.'
  if (code === 'same_password') return 'A nova senha precisa ser diferente da atual.'
  if (code === 'mfa_verification_failed' || msg.includes('invalid totp')) return 'Código incorreto ou expirado.'
  if (code === 'reauthentication_needed') return 'Por segurança, saia e entre de novo antes de trocar a senha.'
  if (msg.includes('fetch')) return 'Sem conexão com o servidor. Verifique a internet.'
  return 'Algo deu errado. Tente de novo.'
}
