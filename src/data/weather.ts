import { useQuery } from '@tanstack/react-query'

/**
 * Clima do topo do Início (Open-Meteo, sem chave). Só o nome da cidade escolhida em Ajustes e as coordenadas
 * dela saem do aparelho — nenhum dado financeiro. Fica só na memória (TanStack Query), nunca em cache offline.
 */
export interface Weather { city: string; temp: number; icon: string; label: string }

const CODES: [number[], string, string][] = [
  [[0], '☀️', 'Céu limpo'],
  [[1, 2], '⛅', 'Parcialmente nublado'],
  [[3], '☁️', 'Nublado'],
  [[45, 48], '🌫️', 'Neblina'],
  [[51, 53, 55, 56, 57], '🌦️', 'Garoa'],
  [[61, 63, 65, 66, 67, 80, 81, 82], '🌧️', 'Chuva'],
  [[71, 73, 75, 77, 85, 86], '❄️', 'Neve'],
  [[95, 96, 99], '⛈️', 'Tempestade'],
]

export function describeWeather(code: number): { icon: string; label: string } {
  const hit = CODES.find(([cs]) => cs.includes(code))
  return hit ? { icon: hit[1], label: hit[2] } : { icon: '🌡️', label: 'Tempo' }
}

export async function fetchWeather(city: string, f: typeof fetch = fetch): Promise<Weather | null> {
  try {
    const g = new URLSearchParams({ name: city, count: '1', language: 'pt', format: 'json' })
    const geo = await (await f(`https://geocoding-api.open-meteo.com/v1/search?${g}`)).json() as { results?: { name: string; latitude: number; longitude: number }[] }
    const place = geo.results?.[0]
    if (!place) return null
    const q = new URLSearchParams({ latitude: String(place.latitude), longitude: String(place.longitude), current: 'temperature_2m,weather_code', timezone: 'America/Sao_Paulo' })
    const now = await (await f(`https://api.open-meteo.com/v1/forecast?${q}`)).json() as { current?: { temperature_2m: number; weather_code: number } }
    if (!now.current) return null
    return { city: place.name, temp: Math.round(now.current.temperature_2m), ...describeWeather(now.current.weather_code) }
  } catch {
    return null
  }
}

/** Sem cidade escolhida, não busca nada. Atualiza a cada 30 min enquanto a tela está aberta. */
export function useWeather(city: string | null) {
  return useQuery({
    queryKey: ['weather', city],
    enabled: !!city,
    queryFn: () => fetchWeather(city ?? ''),
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
  })
}
