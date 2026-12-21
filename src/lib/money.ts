/**
 * Dinheiro é sempre inteiro em centavos. Nunca use ponto flutuante para valores.
 */
export type Cents = number

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function assertCents(value: number): asserts value is Cents {
  if (!Number.isSafeInteger(value)) throw new RangeError(`Valor em centavos inválido: ${value}`)
}

/** 123456 -> "R$ 1.234,56" (com espaço comum, para alinhar e testar de forma estável). */
export function formatCents(cents: Cents): string {
  assertCents(cents)
  const negative = cents < 0
  const abs = Math.abs(cents)
  const reais = Math.trunc(abs / 100)
  const centavos = abs % 100
  const inteiro = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${negative ? '-' : ''}R$ ${inteiro},${centavos.toString().padStart(2, '0')}`
}

/** Formatação do navegador (Intl), útil para leitores de tela. */
export function formatCentsIntl(cents: Cents): string {
  assertCents(cents)
  return brl.format(cents / 100)
}

/**
 * Converte texto digitado em reais ("1.234,56", "1234,5", "R$ 10") para centavos,
 * sem passar por ponto flutuante. Retorna null se não for um valor válido.
 */
export function parseBRLToCents(input: string): Cents | null {
  const cleaned = input.replace(/R\$|\s/g, '').trim()
  if (cleaned === '') return null
  const match = /^(-)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(cleaned)
  if (!match) return null
  const [, sign, intPart = '0', dec = ''] = match
  const reais = Number(intPart.replace(/\./g, ''))
  const centavos = Number(dec.padEnd(2, '0'))
  const total = reais * 100 + centavos
  if (!Number.isSafeInteger(total)) return null
  return sign ? -total : total
}
