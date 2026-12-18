import { computed, ref, watch, type ExtractPropTypes, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import { extractRows } from '../../../../../utils/managementRecords'
import type { IotDevice } from '../../types'
interface MapPoint {
  lnglat: [number, number]
  label: string
}
interface DeviceMapView {
  setZoomAndCenter?: (zoom: number, point: [number, number]) => void
}
interface LocationSource {
  longitude?: unknown
  lng?: unknown
  lon?: unknown
  latitude?: unknown
  lat?: unknown
  geoPoint?: unknown
  geoLocation?: unknown
  locationPoint?: unknown
  coordinate?: unknown
  coordinates?: unknown
  name?: string
  deviceName?: string
}
export const IotDeviceLocationCardProps = { device: { type: Object as PropType<IotDevice>, required: true } } as const
export type IotDeviceLocationCardProps = ExtractPropTypes<typeof IotDeviceLocationCardProps>
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}
function finite(value: unknown) {
  const result = Number(value)
  return Number.isFinite(result) ? result : undefined
}
/** 接受接口历史使用的数组、经纬度字段和逗号字符串，零经纬度保持有效。 */
function coordinates(value: unknown): [number, number] | undefined {
  if (Array.isArray(value) && value.length >= 2) {
    const lon = finite(value[0]),
      lat = finite(value[1])
    return lon !== undefined && lat !== undefined ? [lon, lat] : undefined
  }
  if (typeof value === 'string') return coordinates(value.split(',').map((item) => item.trim()))
  if (value && typeof value === 'object') {
    const object = record(value),
      lon = finite(object.lng ?? object.lon ?? object.longitude),
      lat = finite(object.lat ?? object.latitude)
    return lon !== undefined && lat !== undefined ? [lon, lat] : coordinates(object.coordinates ?? object.coordinate)
  }
}

/** 内置位置优先，设备变化、内置位置补齐和卸载均使旧地理查询失效。 */
export function useIotDeviceLocationCard(props: Readonly<IotDeviceLocationCardProps>) {
  const { t: $t } = useI18n(),
    request = useDeviceRequestSession(() => $t('IotDeviceDetail.location.loadFailed'))
  const queriedPoint = ref<MapPoint | null>(null),
    mapInstance = ref<DeviceMapView>()
  const inlinePoint = computed(() => resolveDevicePoint(props.device))
  const mapPoint = computed(() => inlinePoint.value ?? queriedPoint.value)
  const coordinateText = computed(() => mapPoint.value?.lnglat.join(', ') || '--')
  function displayText(value?: string | null) {
    return value && value.trim() ? value : '--'
  }
  function resolveDevicePoint(source: LocationSource): MapPoint | undefined {
    const lnglat =
      coordinates([source.longitude ?? source.lng ?? source.lon, source.latitude ?? source.lat]) ??
      coordinates(source.geoPoint) ??
      coordinates(source.geoLocation) ??
      coordinates(source.locationPoint) ??
      coordinates(source.coordinate) ??
      coordinates(source.coordinates)
    return lnglat
      ? { lnglat, label: source.name || source.deviceName || props.device.name || props.device.id }
      : undefined
  }
  function normalizeGeoPoint(value: unknown): MapPoint | undefined {
    const item = record(value),
      properties = record(item.properties)
    const lnglat =
      coordinates(record(item.geometry).coordinates) ??
      coordinates(record(item.location).coordinates) ??
      coordinates(item.geoPoint) ??
      coordinates(item.coordinate) ??
      coordinates(item)
    const label = properties.deviceName ?? item.deviceName ?? item.name ?? props.device.name
    return lnglat ? { lnglat, label: String(label ?? '') } : undefined
  }
  async function queryGeoPoint() {
    const id = props.device.id
    if (!id || inlinePoint.value) return
    await request.run<{ result?: unknown }>(
      () =>
        iotDeviceDetailRealApi.queryDeviceGeo({
          pageIndex: 0,
          pageSize: 1,
          terms: [{ column: 'id', value: id, termType: 'eq' }],
        }),
      (response) => {
        const result = response.result,
          features = record(result).features
        const candidates = [...extractRows(result), ...(Array.isArray(features) ? features : []), result]
        queriedPoint.value =
          candidates.map(normalizeGeoPoint).find((value): value is MapPoint => Boolean(value)) ?? null
      },
    )
  }
  function onMapInit(instance: DeviceMapView) {
    mapInstance.value = instance
    if (mapPoint.value) instance.setZoomAndCenter?.(15, mapPoint.value.lnglat)
  }
  watch(
    [() => props.device.id, inlinePoint],
    () => {
      request.invalidate()
      request.error.value = ''
      queriedPoint.value = null
      if (!inlinePoint.value) void queryGeoPoint()
    },
    { immediate: true, flush: 'sync' },
  )
  watch(mapPoint, (point) => {
    if (point) mapInstance.value?.setZoomAndCenter?.(15, point.lnglat)
  })
  return { $t, loading: request.loading, error: request.error, mapPoint, coordinateText, displayText, onMapInit }
}
