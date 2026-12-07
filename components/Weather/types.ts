export interface WeatherLocation {
  id?: string
  name?: string
  longitude?: number | null
  latitude?: number | null
  coverage?: string
}

export type WeatherCondition = 'clear' | 'partlyCloudy' | 'cloudy' | 'overcast' | 'rain' | 'rainShowers'
  | 'thunderstorm' | 'thunderstormWithHail' | 'freezingRain' | 'snow' | 'snowShowers' | 'sleet'
  | 'mist' | 'fog' | 'haze' | 'blowingSand' | 'dust' | 'sandstorm' | 'hot' | 'cold' | 'unknown'

export interface WeatherSample {
  validTime: number
  observedAt?: number | null
  intervalStart?: number | null
  intervalEnd?: number | null
  condition?: { value: WeatherCondition; text: string } | null
  daylight?: boolean | null
  temperatureC?: number | null
  humidityPercent?: number | null
  precipitationMm?: number | null
  accumulationMillis?: number | null
  precipitationMmPerHour?: number | null
  windSpeedMps?: number | null
  windGustMps?: number | null
  windDirectionDegrees?: number | null
  windDirection?: string | null
  dewPointC?: number | null
  visibilityM?: number | null
  seaLevelPressureHpa?: number | null
  cloudCoverPercent?: number | null
  precipitationType?: string | null
  precipitationProbabilityPercent?: number | null
}

export interface WeatherSnapshot {
  product: 'current' | 'hourlyForecast'
  source: string
  requestedLocation?: WeatherLocation
  queryBounds?: number[] | null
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

export type EnvironmentProduct = 'solarRadiation' | 'airQuality' | 'airQualityForecast'
export type WeatherProduct = WeatherSnapshot['product'] | EnvironmentProduct
export type EnvironmentHeader = Omit<WeatherSnapshot, 'product' | 'samples'>
export interface SolarRadiationSnapshot extends EnvironmentHeader {
  samples: { validTime: number; ghiWm2?: number | null; dniWm2?: number | null; dhiWm2?: number | null }[]
}
export interface AirQualityIndex { code: string; name?: string; aqi?: number | null; display?: string; level?: string; category?: string; primaryPollutant?: string }
export interface AirQualityPollutant { code: string; name?: string; value?: number | null; unit?: string | null; averagingMillis?: number | null }
export interface AirQualitySnapshot extends EnvironmentHeader {
  forecast: boolean
  samples: { validTime?: number | null; indexes: AirQualityIndex[]; pollutants: AirQualityPollutant[] }[]
}
