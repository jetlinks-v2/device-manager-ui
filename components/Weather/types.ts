export interface WeatherLocation {
  id?: string
  name?: string
  longitude?: number | null
  latitude?: number | null
  coverage?: string
}

export interface WeatherSample {
  validTime: number
  observedAt?: number | null
  intervalStart?: number | null
  intervalEnd?: number | null
  condition?: string | null
  conditionCode?: string | null
  temperatureC?: number | null
  humidityPercent?: number | null
  precipitationMm?: number | null
  accumulationMillis?: number | null
  precipitationMmPerHour?: number | null
}

export interface WeatherSnapshot {
  product: 'current' | 'hourlyForecast'
  source: string
  requestedLocation?: WeatherLocation
  requestedAreaId?: string | null
  sourceAreaId?: string | null
  sourceAreaName?: string | null
  version: string
  attributions: string[]
  publishedAt?: number | null
  receivedAt: number
  expiresAt: number
  expired: boolean
  samples: WeatherSample[]
}
