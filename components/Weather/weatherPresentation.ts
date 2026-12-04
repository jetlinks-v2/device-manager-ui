import dayjs from 'dayjs'
import type { WeatherLocation, WeatherSample } from './types'

export const formatWeatherTime = (value?: number | null) => value == null ? '—' : dayjs(value).format('YYYY-MM-DD HH:mm')
export const weatherNumber = (value?: number | null, digits = 1) => value == null || !Number.isFinite(value)
  ? '—' : value.toLocaleString(undefined, { maximumFractionDigits: digits, useGrouping: false })
export const weatherCoordinates = (point?: WeatherLocation | null) => `${weatherNumber(point?.longitude, 4)}, ${weatherNumber(point?.latitude, 4)}`

/** Keep zero degrees and the source's qualitative direction; absent values do not imply calm wind. */
export function weatherDirection(degrees?: number | null, label?: string) {
  const angle = degrees != null && Number.isFinite(degrees) ? `${weatherNumber(degrees)}°` : undefined
  return [label, angle].filter(Boolean).join(' · ')
}

/** Attribution comes from an external source; only HTTP(S) links may become clickable. */
export function safeWeatherUrl(value: string): boolean {
  try { return ['https:', 'http:'].includes(new URL(value).protocol) } catch { return false }
}

/** Missing values remain gaps, and only a declared one-hour accumulation is labelled hourly. */
export function weatherForecastData(samples: WeatherSample[]) {
  const ordered = [...samples].sort((a, b) => a.validTime - b.validTime)
  return {
    times: ordered.map(sample => sample.validTime),
    temperature: ordered.map(sample => sample.temperatureC ?? null),
    precipitation: ordered.map(sample => sample.accumulationMillis === 3_600_000 ? sample.precipitationMm ?? null : null),
  }
}
