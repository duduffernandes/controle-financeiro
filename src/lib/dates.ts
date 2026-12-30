/**
 * Datas de lançamento são "date" (sem hora) no formato ISO "aaaa-mm-dd",
 * interpretadas no fuso America/Sao_Paulo.
 */
export type IsoDate = string

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

export function isIsoDate(value: string): value is IsoDate {
  const m = ISO.exec(value)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo)
}

/** "2026-02-03" -> "03/02/2026" */
export function formatDateBR(date: IsoDate): string {
  const m = ISO.exec(date)
  if (!m || !isIsoDate(date)) throw new RangeError(`Data inválida: ${date}`)
  return `${m[3]}/${m[2]}/${m[1]}`
}

/** "03/02/2026" -> "2026-02-03" (ou null se inválida) */
export function parseDateBR(input: string): IsoDate | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input.trim())
  if (!m) return null
  const iso = `${m[3]}-${m[2]}-${m[1]}`
  return isIsoDate(iso) ? iso : null
}

export function daysInMonth(year: number, month1to12: number): number {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate()
}

/** Data de hoje em São Paulo, independente do fuso do aparelho. */
export function todayInSaoPaulo(now: Date = new Date()): IsoDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  return parts
}

/** "Bom dia" (5h–11h), "Boa tarde" (12h–17h) ou "Boa noite", no horário de São Paulo. */
export function greetingInSaoPaulo(now: Date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(now))
  if (hour >= 5 && hour < 12) return 'Bom dia'
  if (hour >= 12 && hour < 18) return 'Boa tarde'
  return 'Boa noite'
}

/** "terça-feira, 29 de dezembro de 2026" */
export function longDateBR(date: IsoDate): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(`${date}T12:00:00Z`))
}
