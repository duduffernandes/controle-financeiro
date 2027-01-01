import { todayInSaoPaulo } from '../lib/dates'

/**
 * Versão do app (pedido do Eduardo, 01/01/27): data da publicação em Brasília + código curto do commit,
 * ex.: "2027.01.02 · 73c9fac". Muda sozinha a cada publicação (vem do build, veja `vite.config.ts`).
 */
export function versionLabel(builtAtIso: string, sha: string): string {
  const date = todayInSaoPaulo(new Date(builtAtIso)).replaceAll('-', '.')
  const short = sha.trim().slice(0, 7)
  return short ? `${date} · ${short}` : date
}

/** Avisa "App atualizado" só quando o aparelho já viu OUTRA versão antes (na 1ª abertura só guarda). */
export const shouldShowUpdate = (seen: string | null, current: string): boolean => seen !== null && seen !== current
