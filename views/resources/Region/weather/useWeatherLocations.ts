import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { getWeatherLocations, type WeatherLocation } from '@device-manager-ui/api/geo/weather'

export function useWeatherLocations() {
  const locations = ref<WeatherLocation[]>([])
  const loading = ref(false)
  const failed = ref(false)
  let disposed = false
  async function load() {
    loading.value = true
    failed.value = false
    try {
      const response = await getWeatherLocations()
      if (disposed) return
      if (response.status === 404) { locations.value = []; return }
      if (!response.success) throw new Error('Weather locations unavailable')
      locations.value = response.result || []
    } catch (error) {
      if (disposed) return
      const status = (error as { status?: number; response?: { status?: number } })?.response?.status
        ?? (error as { status?: number })?.status
      if (status === 404) locations.value = []
      else failed.value = true
    } finally {
      if (!disposed) loading.value = false
    }
  }
  onMounted(load)
  onScopeDispose(() => { disposed = true })
  const available = computed(() => locations.value.length > 0)
  return { locations, loading, failed, available, load }
}
