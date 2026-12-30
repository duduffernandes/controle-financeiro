import { useHomePrefs } from '../../data/homePrefs'
import { useWeather } from '../../data/weather'
import { greetingInSaoPaulo, longDateBR } from '../../lib/dates'
import { monthOf } from '../../lib/months'
import { PageTop } from '../layout/PageTop'
import { MonthPicker } from '../MonthPicker'
import { Personalizar } from './Personalizar'
import { MediaTopo } from './Topo'

/** Topo do Início: saudação, data, clima (cidade escolhida em Ajustes), mês, média e Personalizar. */
export function TopoInicio({ name, today, month, onMonth }: { name: string; today: string; month: string; onMonth: (m: string) => void }) {
  const { weatherCity } = useHomePrefs()
  const weather = useWeather(weatherCity)
  const w = weather.data
  return (
    <PageTop title={`${greetingInSaoPaulo()}, ${name}`}
      subtitle={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{longDateBR(today)}</span>
          {w && (
            <span className="inline-flex items-center gap-1 rounded-full bg-card2 px-2.5 py-0.5 text-xs font-semibold text-ink">
              <span aria-hidden="true">{w.icon}</span><span className="num">{w.temp}°</span> · {w.city}<span className="sr-only">, {w.label}</span>
            </span>
          )}
        </span>
      }
      controls={
        <div role="toolbar" aria-label="Mês e média do Início" className="flex flex-wrap items-center gap-2">
          <div className="rounded-full bg-card shadow-[var(--shadow-soft)] md:bg-card2 md:shadow-none"><MonthPicker value={month} onChange={onMonth} /></div>
          <MediaTopo />
          <Personalizar />
          {month < monthOf(today) && (
            <button type="button" onClick={() => onMonth(monthOf(today))}
              className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-brand underline-offset-2 hover:underline">
              Voltar para hoje
            </button>
          )}
        </div>
      }
    />
  )
}
