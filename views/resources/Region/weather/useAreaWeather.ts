import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { getAreaWeather, querySolarRadiation, queryAirQuality, type AreaWeatherReport } from '@device-manager-ui/api/geo/weather'
import type { WeatherProduct, SolarRadiationSnapshot, AirQualitySnapshot } from '@device-manager-ui/components/Weather/types'

interface ProductState { report?: AreaWeatherReport; solar?: SolarRadiationSnapshot; air?: AirQualitySnapshot; failed?: boolean }

/** Only the active product reads; clock ticks update expiry labels without supplier requests. */
export function useAreaWeather(areaId: Ref<string | undefined>, product: Ref<WeatherProduct> = ref('current'), active: Ref<boolean> = ref(true)) {
  const states = ref<Partial<Record<WeatherProduct, ProductState>>>({})
  const state = computed(() => states.value[product.value])
  const report = computed(() => state.value?.report)
  const solar = computed(() => state.value?.solar), air = computed(() => state.value?.air)
  const loading = ref(false)
  const failed = computed(() => state.value?.failed ?? false)
  const now = ref(Date.now())
  let request = 0
  useIntervalFn(() => { now.value = Date.now() }, 30_000)
  async function load() {
    const id = areaId.value, selected = product.value
    const sequence = ++request
    loading.value = !!id && active.value
    if (!id || !active.value) return
    states.value[selected] = { ...states.value[selected], failed: false }
    try {
      let next: ProductState
      const response = selected === 'solarRadiation' ? await querySolarRadiation({ areaId: id })
        : selected === 'airQuality' || selected === 'airQualityForecast' ? await queryAirQuality({ areaId: id, forecast: selected === 'airQualityForecast' })
        : await getAreaWeather(id, selected)
      if (sequence !== request) return
      if (!response.success) throw new Error('Weather unavailable')
      now.value = Date.now()
      if (selected === 'solarRadiation') next = { solar: response.result as SolarRadiationSnapshot }
      else if (selected === 'airQuality' || selected === 'airQualityForecast') next = { air: response.result as AirQualitySnapshot }
      else next = { report: response.result as AreaWeatherReport }
      states.value[selected] = next
    } catch {
      if (sequence === request) states.value[selected] = { ...states.value[selected], failed: true }
    } finally {
      if (sequence === request) loading.value = false
    }
  }
  watch(areaId, () => { states.value = {} }, { flush: 'sync' })
  watch([areaId, product, active], load, { immediate: true })
  onScopeDispose(() => { request++; states.value = {} })
  const currentExpired = computed(() => !report.value?.current || report.value.current.expiresAt <= now.value)
  const forecastExpired = computed(() => !report.value?.forecast || report.value.forecast.expiresAt <= now.value)
  return { report, solar, air, loading, failed, load, currentExpired, forecastExpired, now }
}
