import { request } from '@jetlinks-web/core'

import type { WeatherLocation, WeatherSnapshot, EnvironmentProduct, SolarRadiationSnapshot, AirQualitySnapshot } from '../../components/Weather/types'
export type { WeatherLocation, WeatherSample, WeatherSnapshot } from '../../components/Weather/types'

/** Select one region, configured location, WGS84 coordinate pair or place name. */
export interface GeoLocationQuery {
  areaId?: string
  location?: string
  longitude?: number
  latitude?: number
  name?: string
  administrativeContext?: string
  exact?: boolean
}
export interface WeatherCapabilities {
  enabled: boolean
  coordinateQueryEnabled: boolean
  nameQueryEnabled: boolean
  coordinateGridSize: number
  locations: WeatherLocation[]
  products?: EnvironmentProduct[]
  weatherProducts?: WeatherSnapshot['product'][]
  providers?: Record<string, string>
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
export const resolveGeoLocation = (query: GeoLocationQuery, signal?: AbortSignal): Promise<WeatherResponse<WeatherLocation | null>> => request.post('/area/weather/location/_resolve', query, { hiddenError: true, signal })
export const queryCurrentWeather = (query: GeoLocationQuery, signal?: AbortSignal): Promise<WeatherResponse<WeatherQueryResult>> => request.post('/area/weather/current/_query', query, { hiddenError: true, signal })
export const queryWeatherForecast = (query: GeoLocationQuery, signal?: AbortSignal): Promise<WeatherResponse<WeatherQueryResult>> => request.post('/area/weather/forecast/_query', query, { hiddenError: true, signal })
export const getAreaWeather = (id: string, product?: WeatherSnapshot['product'], signal?: AbortSignal): Promise<WeatherResponse<AreaWeatherReport>> => request.get(`/area/${encodeURIComponent(id)}/weather`, product ? { product } : {}, { hiddenError: true, signal })
export const querySolarRadiation = (query: GeoLocationQuery, signal?: AbortSignal): Promise<WeatherResponse<SolarRadiationSnapshot>> => request.post('/area/weather/solar/_query', query, { hiddenError: true, signal })
export const queryAirQuality = (query: GeoLocationQuery & { forecast?: boolean }, signal?: AbortSignal): Promise<WeatherResponse<AirQualitySnapshot>> => request.post('/area/weather/air-quality/_query', query, { hiddenError: true, signal })
