import { describe, expect, it, vi } from 'vitest'
import { describeWeather, fetchWeather } from './weather'

describe('describeWeather', () => {
  it('traduz os códigos do Open-Meteo em ícone e texto', () => {
    expect(describeWeather(0)).toEqual({ icon: '☀️', label: 'Céu limpo' })
    expect(describeWeather(2).label).toBe('Parcialmente nublado')
    expect(describeWeather(63).label).toBe('Chuva')
    expect(describeWeather(95).label).toBe('Tempestade')
    expect(describeWeather(999).label).toBe('Tempo')
  })
})

describe('fetchWeather', () => {
  it('busca a cidade e o tempo atual, mandando só o nome da cidade e as coordenadas', async () => {
    const calls: string[] = []
    const fake = vi.fn(async (url: string) => {
      calls.push(url)
      if (url.includes('geocoding-api')) return new Response(JSON.stringify({ results: [{ name: 'Cidade Exemplo', latitude: -10.5, longitude: -40.25 }] }))
      return new Response(JSON.stringify({ current: { temperature_2m: 27.4, weather_code: 2 } }))
    })
    const w = await fetchWeather('Cidade Exemplo', fake as unknown as typeof fetch)
    expect(w).toEqual({ city: 'Cidade Exemplo', temp: 27, icon: '⛅', label: 'Parcialmente nublado' })
    expect(calls[0]).toBe('https://geocoding-api.open-meteo.com/v1/search?name=Cidade+Exemplo&count=1&language=pt&format=json')
    expect(calls[1]).toBe('https://api.open-meteo.com/v1/forecast?latitude=-10.5&longitude=-40.25&current=temperature_2m%2Cweather_code&timezone=America%2FSao_Paulo')
  })
  it('cidade não encontrada ou erro de rede: null, sem quebrar a tela', async () => {
    const vazio = vi.fn(async () => new Response(JSON.stringify({})))
    expect(await fetchWeather('Lugar nenhum', vazio as unknown as typeof fetch)).toBeNull()
    const falha = vi.fn(async () => { throw new Error('sem rede') })
    expect(await fetchWeather('Cidade Exemplo', falha as unknown as typeof fetch)).toBeNull()
  })
})
