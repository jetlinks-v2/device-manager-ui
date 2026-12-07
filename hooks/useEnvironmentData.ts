import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { getAreaWeather, queryCurrentWeather, queryWeatherForecast, querySolarRadiation, queryAirQuality, type AreaWeatherReport, type GeoLocationQuery } from '@device-manager-ui/api/geo/weather'
import type { WeatherProduct, SolarRadiationSnapshot, AirQualitySnapshot } from '@device-manager-ui/components/Weather/types'

interface ProductState { report?: AreaWeatherReport; solar?: SolarRadiationSnapshot; air?: AirQualitySnapshot; failed?: boolean }

/** Only the active product reads; clock ticks update expiry labels without supplier requests. */
export function useEnvironmentData(query: Ref<GeoLocationQuery | undefined>, product: Ref<WeatherProduct> = ref('current'), active: Ref<boolean> = ref(true)) {
  const states = ref<Partial<Record<WeatherProduct, ProductState>>>({})
  const queryKey = computed(() => JSON.stringify(query.value))
  const state = computed(() => states.value[product.value])
  const report = computed(() => state.value?.report)
  const solar = computed(() => state.value?.solar), air = computed(() => state.value?.air)
  const loading = ref(false)
  const failed = computed(() => state.value?.failed ?? false)
  const now = ref(Date.now())
  let request = 0
  let controller: AbortController | undefined
  useIntervalFn(() => { now.value = Date.now() }, 30_000)
  async function load() {
    const input = query.value ? { ...query.value } : undefined, selected = product.value
    const sequence = ++request
    controller?.abort()
    loading.value = !!input && active.value
    if (!input || !active.value) return
    controller = new AbortController()
    const signal = controller.signal
    states.value[selected] = { ...states.value[selected], failed: false }
    try {
      let next: ProductState
      const response = selected === 'solarRadiation' ? await querySolarRadiation(input, signal)
        : selected === 'airQuality' || selected === 'airQualityForecast' ? await queryAirQuality({ ...input, forecast: selected === 'airQualityForecast' }, signal)
        : input.areaId ? await getAreaWeather(input.areaId, selected, signal)
        : selected === 'current' ? await queryCurrentWeather(input, signal) : await queryWeatherForecast(input, signal)
      if (sequence !== request) return
      if (!response.success) throw new Error('Weather unavailable')
      now.value = Date.now()
      if (selected === 'solarRadiation') next = { solar: response.result as SolarRadiationSnapshot }
      else if (selected === 'airQuality' || selected === 'airQualityForecast') next = { air: response.result as AirQualitySnapshot }
      else if (input.areaId) next = { report: response.result as AreaWeatherReport }
      else {
        const result = response.result as import('@device-manager-ui/api/geo/weather').WeatherQueryResult | undefined
        next = { report: result ? { location: result.requestedLocation, queryBounds: result.queryBounds,
          [selected === 'current' ? 'current' : 'forecast']: result.snapshot } : undefined }
      }
      states.value[selected] = next
    } catch {
      if (sequence === request) states.value[selected] = { ...states.value[selected], failed: true }
    } finally {
      if (sequence === request) loading.value = false
    }
  }
  watch(queryKey, () => { request++; controller?.abort(); states.value = {} }, { flush: 'sync' })
  watch(active, value => { if (!value) { request++; controller?.abort(); loading.value = false } }, { flush: 'sync' })
  watch([queryKey, product, active], load, { immediate: true })
  onScopeDispose(() => { request++; controller?.abort(); states.value = {} })
  const currentExpired = computed(() => !report.value?.current || report.value.current.expiresAt <= now.value)
  const forecastExpired = computed(() => !report.value?.forecast || report.value.forecast.expiresAt <= now.value)
  return { report, solar, air, loading, failed, load, currentExpired, forecastExpired, now }
}
