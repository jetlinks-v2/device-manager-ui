import { request } from '@jetlinks-web/core'

import type { WeatherLocation, WeatherSnapshot } from '../../components/Weather/types'
export type { WeatherLocation, WeatherSample, WeatherSnapshot } from '../../components/Weather/types'

export interface WeatherQuery { location?: string; longitude?: number; latitude?: number; exact?: boolean }
export interface WeatherCapabilities {
  enabled: boolean
  coordinateQueryEnabled: boolean
  nameQueryEnabled: boolean
  coordinateGridSize: number
  locations: WeatherLocation[]
}
export interface WeatherQueryResult { requestedLocation: WeatherLocation; queryBounds?: number[] | null; snapshot: WeatherSnapshot }

export interface AreaWeatherReport {
  requestedAreaId?: string
  requestedAreaName?: string
  sourceAreaId?: string | null
  sourceAreaName?: string | null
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
