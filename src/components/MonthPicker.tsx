import { monthLabel, shiftMonth, type YearMonth } from '../lib/months'

export function MonthPicker({ value, onChange }: { value: YearMonth; onChange: (v: YearMonth) => void }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Mês">
      <button type="button" className="min-h-11 min-w-11 rounded-lg hover:bg-card" onClick={() => onChange(shiftMonth(value, -1))}
        aria-label="Mês anterior">‹</button>
      <span className="min-w-40 text-center font-medium" aria-live="polite">{monthLabel(value)}</span>
      <button type="button" className="min-h-11 min-w-11 rounded-lg hover:bg-card" onClick={() => onChange(shiftMonth(value, 1))}
        aria-label="Próximo mês">›</button>
    </div>
  )
}
