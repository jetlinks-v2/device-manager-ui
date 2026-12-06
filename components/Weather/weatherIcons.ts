export type WeatherIconKind = 'sun' | 'moon' | 'cloud' | 'partlyCloudy' | 'cloudyNight' | 'rain' | 'thunder'
  | 'snow' | 'sleet' | 'fog' | 'haze' | 'dust' | 'hot' | 'cold' | 'unknown' | 'humidity' | 'precipitation' | 'intensity' | 'dewPoint'

// Source codes are not universal: https://github.com/qwd/Icons/blob/main/icons-list.json
const qweatherGroups: [WeatherIconKind, string][] = [
  ['sun', '100'], ['moon', '150'], ['cloud', '101 104'], ['partlyCloudy', '102 103'], ['cloudyNight', '151 152 153'],
  ['rain', '300 301 305 306 307 308 309 310 311 312 313 314 315 316 317 318 350 351 399'],
  ['thunder', '302 303 304'], ['snow', '400 401 402 403 406 407 408 409 410 456 457 499'], ['sleet', '404 405'],
  ['fog', '500 501 509 510 514 515'], ['haze', '502 511 512 513'], ['dust', '503 504 507 508'],
  ['hot', '900'], ['cold', '901'],
]
const qweatherIcons = new Map(qweatherGroups.flatMap(([kind, codes]) => codes.split(' ').map(code => [code, kind] as const)))

/** Never infer a weather condition from translated supplier text or another source's code. */
export function weatherIconKind(source?: string, code?: string | null): WeatherIconKind {
  return source === 'qweather' && code != null ? qweatherIcons.get(code) ?? 'unknown' : 'unknown'
}
