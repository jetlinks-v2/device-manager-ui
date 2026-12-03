import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { getAreaWeather, type AreaWeatherReport } from '@device-manager-ui/api/geo/weather'

export function useAreaWeather(areaId: Ref<string | undefined>) {
  const report = ref<AreaWeatherReport>()
  const loading = ref(false)
  const failed = ref(false)
  const now = ref(Date.now())
  let request = 0
  useIntervalFn(() => { now.value = Date.now() }, 30_000)
  async function load() {
    const id = areaId.value
    const sequence = ++request
    report.value = undefined
    failed.value = false
    loading.value = !!id
    if (!id) return
    try {
      const response = await getAreaWeather(id)
      if (sequence !== request) return
      if (!response.success) throw new Error('Weather unavailable')
      now.value = Date.now()
      report.value = response.result
    } catch {
      if (sequence === request) failed.value = true
    } finally {
      if (sequence === request) loading.value = false
    }
  }
  watch(areaId, load, { immediate: true })
  onScopeDispose(() => { request++ })
  const currentExpired = computed(() => !report.value?.current || report.value.current.expiresAt <= now.value)
  const forecastExpired = computed(() => !report.value?.forecast || report.value.forecast.expiresAt <= now.value)
  return { report, loading, failed, load, currentExpired, forecastExpired }
}
