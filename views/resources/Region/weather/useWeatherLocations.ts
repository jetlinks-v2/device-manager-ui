import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { useIntervalFn } from '@vueuse/core'
import { getWeatherCapabilities, type WeatherLocation } from '@device-manager-ui/api/geo/weather'

export function useWeatherLocations() {
  const locations = ref<WeatherLocation[]>([])
  const enabled = ref(false)
  const coordinateQueryEnabled = ref(false)
  const loading = ref(false)
  const failed = ref(false)
  let disposed = false
  async function load() {
    if (loading.value) return
    loading.value = true
    failed.value = false
    try {
      const response = await getWeatherCapabilities()
      if (disposed) return
      if (response.status === 404) { enabled.value = false; coordinateQueryEnabled.value = false; locations.value = []; return }
      if (!response.success) throw new Error('Weather locations unavailable')
      enabled.value = response.result.enabled
      coordinateQueryEnabled.value = response.result.coordinateQueryEnabled
      locations.value = response.result.locations || []
    } catch (error) {
      if (disposed) return
      const status = (error as { status?: number; response?: { status?: number } })?.response?.status
        ?? (error as { status?: number })?.status
      if (status === 404) { enabled.value = false; coordinateQueryEnabled.value = false; locations.value = [] }
      else failed.value = true
    } finally {
      if (!disposed) loading.value = false
    }
  }
  onMounted(load)
  useIntervalFn(() => { if (typeof document === 'undefined' || document.visibilityState === 'visible') load() }, 30_000)
  onScopeDispose(() => { disposed = true })
  const available = computed(() => enabled.value && (locations.value.length > 0 || coordinateQueryEnabled.value))
  return { locations, loading, failed, available, coordinateQueryEnabled, load }
}
