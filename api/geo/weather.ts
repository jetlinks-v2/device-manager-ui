import { request } from '@jetlinks-web/core'

export interface WeatherLocation {
  id?: string
  name?: string
  longitude?: number | null
  latitude?: number | null
  coverage?: string
}

export interface WeatherQuery { location?: string; longitude?: number; latitude?: number; exact?: boolean }
export interface WeatherCapabilities {
  enabled: boolean
  coordinateQueryEnabled: boolean
  nameQueryEnabled: boolean
  coordinateGridSize: number
  locations: WeatherLocation[]
}
export interface WeatherQueryResult { requestedLocation: WeatherLocation; queryBounds?: number[] | null; snapshot: WeatherSnapshot }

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
  version: string
  attributions: string[]
  publishedAt?: number | null
  receivedAt: number
  expiresAt: number
  expired: boolean
  samples: WeatherSample[]
}

export interface AreaWeatherReport {
  location?: WeatherLocation | null
  current?: WeatherSnapshot | null
  forecast?: WeatherSnapshot | null
  queryBounds?: number[] | null
}

interface WeatherResponse<T> { success: boolean; result: T; status?: number }

export const getWeatherLocations = (): Promise<WeatherResponse<WeatherLocation[]>> => request.get('/area/weather/locations', {}, { hiddenError: true })
export const getWeatherCapabilities = (): Promise<WeatherResponse<WeatherCapabilities>> => request.get('/area/weather/capabilities', {}, { hiddenError: true })
export const queryCurrentWeather = (query: WeatherQuery): Promise<WeatherResponse<WeatherQueryResult>> => request.post('/area/weather/current/_query', query)
export const queryWeatherForecast = (query: WeatherQuery): Promise<WeatherResponse<WeatherQueryResult>> => request.post('/area/weather/forecast/_query', query)
export const getAreaWeather = (id: string): Promise<WeatherResponse<AreaWeatherReport>> => request.get(`/area/${encodeURIComponent(id)}/weather`, {}, { hiddenError: true })
