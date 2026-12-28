import { monthLabel, shiftMonth, type YearMonth } from '../lib/months'

/** `prefix` troca o rótulo (ex.: "Fatura que vence em"); as setas andam de mês em mês. */
export function MonthPicker({ value, onChange, prefix }: { value: YearMonth; onChange: (v: YearMonth) => void; prefix?: string }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={prefix ? 'Fatura' : 'Mês'}>
      <button type="button" className="min-h-11 min-w-11 rounded-lg hover:bg-card" onClick={() => onChange(shiftMonth(value, -1))}
        aria-label={prefix ? 'Fatura anterior' : 'Mês anterior'}>‹</button>
      <span className="min-w-40 text-center font-medium" aria-live="polite">{prefix ? `${prefix} ${monthLabel(value)}` : monthLabel(value)}</span>
      <button type="button" className="min-h-11 min-w-11 rounded-lg hover:bg-card" onClick={() => onChange(shiftMonth(value, 1))}
        aria-label={prefix ? 'Próxima fatura' : 'Próximo mês'}>›</button>
    </div>
  )
}
