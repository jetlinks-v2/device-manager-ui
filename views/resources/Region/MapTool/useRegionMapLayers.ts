import { onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import { ConcurrencyControl } from '@jetlinks-web-core/utils/concurrency-control'
import { getAreaMap } from '@device-manager-ui/api/geo/map'
import { regionGeoJson, type RegionFeature } from './regionGeoJson'
import { detailSize, type MapViewport } from './mapViewport'
import { DISTRICT_LEVEL } from '../util'
import type { RegionMapScene } from './useRegionMapView'

const EXPAND_PIXELS = 240, COLLAPSE_PIXELS = 180
const REQUEST_CONCURRENCY = 4, REQUEST_BUDGET = 12, DETAIL_BUDGET = 256, CACHE_SIZE = 32

/** Screen-space detail uses the existing region reads; no national county preload. */
export function useRegionMapLayers(scene: Ref<RegionMapScene | undefined>, viewport: Ref<MapViewport | undefined>, visible: Ref<boolean>) {
  const features = shallowRef<RegionFeature[]>([]), loading = ref(false), failed = ref(false), limited = ref(false)
  const cache = new Map<string, { width: number; features: RegionFeature[] }>()
  let controller: AbortController | undefined, expanded = new Set<string>()
  let commitTimer: ReturnType<typeof setTimeout> | undefined
  async function load() {
    controller?.abort()
    if (commitTimer) { clearTimeout(commitTimer); commitTimer = undefined }
    const root = scene.value, view = viewport.value
    if (!root) { features.value = []; loading.value = false; return }
    if (!visible.value || !view) { features.value = root.children.features; loading.value = false; return }
    const request = new AbortController(); controller = request
    const seeds = root.children.features.length ? root.children.features : root.boundary.features
    const resolved = new Map<string, RegionFeature[]>()
    const render = (feature: RegionFeature): RegionFeature[] => {
      const children = resolved.get(String(feature.properties.areaId || ''))
      return children ? [{ ...feature, properties: { ...feature.properties, context: true } }, ...children.flatMap(render)] : [feature]
    }
    const commit = () => {
      commitTimer = undefined
      if (!request.signal.aborted) features.value = seeds.flatMap(render).filter(feature => feature.properties.areaId !== root.area.id)
    }
    const scheduleCommit = () => { if (!commitTimer && !request.signal.aborted) commitTimer = setTimeout(commit, 50) }
    loading.value = true; failed.value = false; limited.value = false
    const control = new ConcurrencyControl(REQUEST_CONCURRENCY), pending = new Map<string, Promise<RegionFeature[]>>(), nextExpanded = new Set<string>()
    let reads = 0, remaining = DETAIL_BUDGET
    async function detail(feature: RegionFeature): Promise<RegionFeature[]> {
      if (request.signal.aborted) return [feature]
      const id = String(feature.properties.areaId || ''), size = detailSize(feature, view!)
      if (!id || feature.properties.expandable === false || Number(feature.properties.catalogLevel) >= DISTRICT_LEVEL
        || size < (expanded.has(id) ? COLLAPSE_PIXELS : EXPAND_PIXELS)) return [feature]
      if (remaining <= 0 || reads >= REQUEST_BUDGET) { limited.value = true; return [feature] }
      const resolution = 2 ** Math.ceil(Math.log2(Math.max(1, size)))
      try {
        const cacheKey = `${id}:${view!.bounds.join(':')}`
        let children = cache.get(cacheKey)
        if (!children || children.width < resolution) {
          let operation = pending.get(id)
          if (!operation) {
            reads++
            operation = control.add(async () => {
              request.signal.throwIfAborted()
              const response = await getAreaMap(id, resolution, request.signal, { boundary: false, bounds: view!.bounds })
              if (!response.success) throw new Error('Region detail unavailable')
              const values = regionGeoJson(response.result.children)?.features || []
              if (!request.signal.aborted) {
                if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!)
                cache.set(cacheKey, { width: resolution, features: values })
              }
              return values
            })
            pending.set(id, operation)
          }
          children = { width: resolution, features: await operation }
        }
        request.signal.throwIfAborted()
        if (!children.features.length) return [feature]
        if (children.features.length > remaining) { limited.value = true; return [feature] }
        remaining -= children.features.length; nextExpanded.add(id)
        resolved.set(id, children.features); scheduleCommit()
        await Promise.all(children.features.map(detail))
        return [feature]
      } catch {
        if (!request.signal.aborted) failed.value = true
        return [feature]
      }
    }
    await Promise.all(seeds.map(detail))
    if (!request.signal.aborted) {
      if (commitTimer) clearTimeout(commitTimer)
      commit(); expanded = nextExpanded; loading.value = false
    }
  }
  watch(() => scene.value?.area.id, () => { controller?.abort(); cache.clear(); expanded.clear() })
  watch([scene, viewport, visible], load, { immediate: true })
  onBeforeUnmount(() => { controller?.abort(); if (commitTimer) clearTimeout(commitTimer) })
  return { features, loading, failed, limited, load }
}
