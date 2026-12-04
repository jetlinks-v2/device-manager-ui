import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue'
import { getAreaMap, getGeoProvider, MAP_OBJECT_LIMIT, streamMapObjects, type GeoMapPoint, type MapArea } from '@device-manager-ui/api/geo/map'
import { getBuiltinGeography, getRegion } from '@device-manager-ui/api/geo/region'
import { ConcurrencyControl } from '@jetlinks-web-core/utils/concurrency-control'
import { regionGeoJson, type RegionFeatureCollection } from './regionGeoJson'

export interface RegionMapScene {
  area: MapArea
  boundary: RegionFeatureCollection
  children: RegionFeatureCollection
  unavailable: number
}
const empty = (): RegionFeatureCollection => ({ type: 'FeatureCollection', features: [] })
const status = (error: unknown) => (error as { response?: { status?: number }; status?: number })?.response?.status
  ?? (error as { status?: number })?.status

export function useRegionMapView(area: Ref<MapArea>, width: Ref<number>) {
  const scene = shallowRef<RegionMapScene>(), points = shallowRef<GeoMapPoint[]>([])
  const loading = ref(false), failed = ref(false), childrenVisible = ref(true), objectsVisible = ref(true)
  const pointsLoading = ref(false), pointsFailed = ref(false), truncated = ref(false), requiresUpdate = ref(false)
  const mismatched = ref(0), revision = ref(0)
  let controller: AbortController | undefined, streamController: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const locations = new Map<string, GeoMapPoint>()
  const features = new Map<string, RegionFeatureCollection | undefined>()
  const shape = computed(() => {
    const values = scene.value?.boundary.features
    if (!values?.length) return undefined
    return values.length === 1 ? values[0].geometry : { type: 'GeometryCollection', coordinates: values.map(value => value.geometry) }
  })
  const coordinateSystem = computed(() => String(scene.value?.boundary.features[0]?.properties.coordinateSystem || 'GCJ-02'))
  const flush = () => { timer = undefined; points.value = [...locations.values()] }
  function stopObjects() {
    streamController?.abort()
    if (timer) clearTimeout(timer)
    timer = undefined; pointsLoading.value = false
  }
  async function loadObjects() {
    stopObjects(); locations.clear(); points.value = []; pointsFailed.value = false; truncated.value = false; mismatched.value = 0
    requiresUpdate.value = false
    if (!objectsVisible.value || !shape.value) return
    const request = new AbortController(); streamController = request; pointsLoading.value = true
    try {
      const provider = await getGeoProvider(request.signal)
      if (request.signal.aborted) return
      if (!provider.success) throw new Error('Geographic provider unavailable')
      if (typeof provider.result.supportsRangeSearch !== 'boolean') { requiresUpdate.value = true; return }
      await streamMapObjects(shape.value, request.signal, batch => {
        if (request.signal.aborted) return
        for (const point of batch) {
          if (point.coordinateSystem && point.coordinateSystem !== coordinateSystem.value) { mismatched.value++; continue }
          const key = `${point.objectType}:${point.objectId}`
          if (!locations.has(key)) {
            if (locations.size >= MAP_OBJECT_LIMIT) throw new Error('Geographic stream exceeded display limit')
            locations.set(key, point)
          }
        }
        if (!timer) timer = setTimeout(flush, 100)
      }, limited => { if (!request.signal.aborted) truncated.value = limited })
    } catch {
      if (!request.signal.aborted) pointsFailed.value = true
    } finally {
      if (!request.signal.aborted) { if (timer) clearTimeout(timer); flush(); pointsLoading.value = false }
    }
  }

  async function geometry(row: MapArea & { properties?: { type?: string } }, signal: AbortSignal) {
    let value = regionGeoJson(row.geoJson, row.name)
    if (!value && row.builtin !== false && row.properties?.type !== 'custom' && row.code && /^[0-9]{6}$/.test(row.code)) {
      if (features.has(row.code)) value = features.get(row.code)
      else {
        try {
          const response = await getBuiltinGeography(row.code, signal)
          if (!response.success && response.status !== 404) throw new Error('Boundary unavailable')
          value = regionGeoJson(response.result, row.name)
          if (!signal.aborted) {
            if (features.size >= 64) features.delete(features.keys().next().value!)
            features.set(row.code, value)
          }
        } catch (error) { if (status(error) !== 404) throw error }
      }
    }
    return value?.features.map(feature => ({ ...feature, properties: { ...feature.properties, name: row.name, areaId: row.id, i18nMessages: row.i18nMessages } })) || []
  }

  /** Rolling upgrades retain the original directory/geography endpoints, with bounded parallel reads. */
  async function legacyScene(signal: AbortSignal): Promise<RegionMapScene> {
    const selected = { ...area.value }, control = new ConcurrencyControl(4)
    const boundary = { type: 'FeatureCollection' as const, features: await geometry(selected, signal) }
    const children = empty(); let unavailable = 0
    const canDescend = (row: MapArea & { properties?: { type?: string; catalogLevel?: number } }) => row.builtin === false
      || row.properties?.type === 'custom' || (row.catalogLevel ?? row.properties?.catalogLevel ?? (row.level ?? 3) + 1) < 4
    let parents = canDescend(selected) ? [selected.id] : []
    while (parents.length && !signal.aborted) {
      const response = await getRegion({ paging: false, includes: ['id', 'parentId', 'name', 'code', 'level', 'i18nMessages', 'geoJson', 'properties'],
        terms: [{ column: 'parentId', termType: 'in', value: parents }] }, signal)
      if (!response.success) throw new Error('Region layer unavailable')
      const rows = response.result as (MapArea & { properties?: { type?: string; catalogLevel?: number } })[]
      const layers = await Promise.all(rows.map(row => control.add(() => geometry(row, signal))))
      parents = []
      rows.forEach((row, index) => {
        if (layers[index].length) children.features.push(...layers[index])
        else if (canDescend(row)) parents.push(row.id)
        else unavailable++
      })
    }
    return { area: selected, boundary, children, unavailable }
  }

  async function load() {
    controller?.abort(); stopObjects()
    const request = new AbortController(); controller = request
    scene.value = undefined; points.value = []; loading.value = true; failed.value = false
    try {
      let next: RegionMapScene
      try {
        const response = await getAreaMap(area.value.id, Math.max(1, Math.round(width.value || 1200)), request.signal)
        if (!response.success) throw { status: response.status }
        const data = response.result
        next = { area: data.area, boundary: regionGeoJson(data.boundary) || empty(), children: regionGeoJson(data.children) || empty(), unavailable: data.unavailable.length }
      } catch (error) {
        if (status(error) !== 404) throw error
        next = await legacyScene(request.signal)
      }
      if (request.signal.aborted) return
      scene.value = next; revision.value++; void loadObjects()
    } catch { if (!request.signal.aborted) failed.value = true }
    finally { if (!request.signal.aborted) loading.value = false }
  }
  watch(() => area.value.id, load, { immediate: true })
  watch(objectsVisible, loadObjects)
  onBeforeUnmount(() => { controller?.abort(); stopObjects(); features.clear() })
  return { scene, points, loading, failed, load, childrenVisible, objectsVisible, pointsLoading, pointsFailed, truncated, requiresUpdate,
    mismatched, coordinateSystem, shape, revision, loadObjects }
}
