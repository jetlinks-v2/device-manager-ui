import type { WeatherCondition } from './types'

export type WeatherIconKind = 'sun' | 'moon' | 'cloud' | 'partlyCloudy' | 'cloudyNight' | 'rain' | 'thunder'
  | 'snow' | 'sleet' | 'fog' | 'haze' | 'dust' | 'hot' | 'cold' | 'unknown' | 'humidity' | 'precipitation' | 'intensity' | 'dewPoint'

const icons: Record<WeatherCondition, WeatherIconKind> = {
  clear: 'sun', partlyCloudy: 'partlyCloudy', cloudy: 'cloud', overcast: 'cloud',
  rain: 'rain', rainShowers: 'rain', thunderstorm: 'thunder', thunderstormWithHail: 'thunder', freezingRain: 'rain',
  snow: 'snow', snowShowers: 'snow', sleet: 'sleet', mist: 'fog', fog: 'fog', haze: 'haze',
  blowingSand: 'dust', dust: 'dust', sandstorm: 'dust', hot: 'hot', cold: 'cold', unknown: 'unknown',
}

/** Artwork consumes platform semantics and source-declared daylight, never a provider identifier. */
export function weatherIconKind(condition?: WeatherCondition | null, daylight?: boolean | null): WeatherIconKind {
  if (daylight === false && condition === 'clear') return 'moon'
  if (daylight === false && (condition === 'partlyCloudy' || condition === 'cloudy')) return 'cloudyNight'
  return condition ? icons[condition] ?? 'unknown' : 'unknown'
}
