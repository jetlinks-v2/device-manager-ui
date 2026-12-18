import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { getWeatherCapabilities, type WeatherLocation } from '@device-manager-ui/api/geo/weather'

export function useWeatherLocations() {
  const locations = ref<WeatherLocation[]>([])
  const enabled = ref(false)
  const coordinateQueryEnabled = ref(false)
  const nameQueryEnabled = ref(false)
  const loading = ref(false)
  const failed = ref(false)
  const products = ref<import('@device-manager-ui/components/Weather/types').EnvironmentProduct[]>([])
  const weatherProducts = ref<import('@device-manager-ui/components/Weather/types').WeatherSnapshot['product'][]>([])
  let disposed = false
  async function load() {
    if (loading.value) return
    loading.value = true
    failed.value = false
    try {
      const response = await getWeatherCapabilities()
      if (disposed) return
      if (response.status === 404) { enabled.value = false; coordinateQueryEnabled.value = false; nameQueryEnabled.value = false; locations.value = []; return }
      if (!response.success) throw new Error('Weather locations unavailable')
      enabled.value = response.result.enabled
      products.value = response.result.products || []
      weatherProducts.value = response.result.weatherProducts ?? ['current', 'hourlyForecast']
      coordinateQueryEnabled.value = response.result.coordinateQueryEnabled
      nameQueryEnabled.value = response.result.nameQueryEnabled ?? false
      locations.value = response.result.locations || []
    } catch (error) {
      if (disposed) return
      const status = (error as { status?: number; response?: { status?: number } })?.response?.status
        ?? (error as { status?: number })?.status
      if (status === 404) { enabled.value = false; coordinateQueryEnabled.value = false; nameQueryEnabled.value = false; locations.value = [] }
      else failed.value = true
    } finally {
      if (!disposed) loading.value = false
    }
  }
  onMounted(load)
  onScopeDispose(() => { disposed = true })
  const available = computed(() => enabled.value && (weatherProducts.value.length > 0 || products.value.length > 0))
  return { locations, loading, failed, available, coordinateQueryEnabled, nameQueryEnabled, products, weatherProducts, load }
}
