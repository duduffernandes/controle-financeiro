/** Reconhece parcelas na descrição: "3/10", "03 DE 10", "PARC 3/10", "Parcela 3 de 10". */
export function detectInstallment(description: string): { number: number; total: number } | null {
  const s = description.toUpperCase()
  const patterns = [
    /PARC(?:ELA)?\.?\s*(\d{1,2})\s*(?:\/|DE)\s*(\d{1,2})/,
    /(?:^|[^\d/])(\d{1,2})\s*\/\s*(\d{1,2})(?!\s*\/|\d)/,
    /(?:^|\s)(\d{1,2})\s+DE\s+(\d{1,2})(?:\s|$)/,
  ]
  for (const p of patterns) {
    const m = p.exec(s)
    if (!m) continue
    const n = Number(m[1])
    const total = Number(m[2])
    if (n >= 1 && total >= 2 && n <= total && total <= 72) return { number: n, total }
  }
  return null
}

/** Remove o "3/10" da descrição para agrupar as parcelas de uma mesma compra. */
export function stripInstallment(description: string): string {
  return description
    .replace(/PARC(?:ELA)?\.?\s*\d{1,2}\s*(?:\/|DE)\s*\d{1,2}/gi, '')
    .replace(/(^|[^\d/])\d{1,2}\s*\/\s*\d{1,2}(?!\s*\/|\d)/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s-]+$/, '')
    .trim()
}
