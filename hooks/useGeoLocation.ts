import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { resolveGeoLocation, type GeoLocationQuery, type WeatherLocation } from '@device-manager-ui/api/geo/weather'

/** One interactive location context is shared by all visible environment products. */
export function useGeoLocation(query: Ref<GeoLocationQuery | undefined>, active: Ref<boolean>) {
  const location = shallowRef<WeatherLocation>()
  const status = ref<'idle' | 'loading' | 'resolved' | 'unresolved' | 'ambiguous' | 'failed'>('idle')
  let identity = '', settled = false, generation = 0
  const queryKey = computed(() => JSON.stringify(query.value))
  let controller: AbortController | undefined
  async function resolve(force = false) {
    const key = JSON.stringify(query.value)
    if (key !== identity) { identity = key; settled = false; location.value = undefined; status.value = 'idle' }
    if (!active.value || !query.value) { generation++; controller?.abort(); if (status.value === 'loading') status.value = 'idle'; return }
    if (settled && !force) return
    const token = ++generation
    controller?.abort(); controller = new AbortController()
    settled = false
    status.value = 'loading'
    try {
      const response = await resolveGeoLocation(query.value, controller.signal)
      if (token !== generation) return
      if (!response.success) throw response
      const point = response.result
      location.value = point && Number.isFinite(point.longitude) && Number.isFinite(point.latitude) ? point : undefined
      status.value = location.value ? 'resolved' : 'unresolved'
      settled = true
    } catch (error) {
      if (token !== generation) return
      const failure = error as { code?: string; response?: { data?: { code?: string } } }
      const code = failure?.response?.data?.code ?? failure?.code
      status.value = code === 'geo_location_ambiguous' ? 'ambiguous' : 'failed'
      settled = true
    }
  }
  watch([queryKey, active], () => { void resolve() }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => { generation++; controller?.abort() })
  return { location, status, ready: computed(() => status.value === 'resolved'), resolve: () => resolve(true) }
}
