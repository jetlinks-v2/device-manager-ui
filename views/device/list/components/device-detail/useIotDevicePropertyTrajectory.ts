import { computed, type ComputedRef, onActivated, onDeactivated, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { Dayjs } from 'dayjs'

import { useI18n } from 'vue-i18n'
import { iotDeviceDetailRealApi } from '@device-manager-ui/api/deviceDetail'
import { extractRows } from '../../../../../utils/managementRecords'
import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'

type TimeRange = [Dayjs, Dayjs] | undefined

export interface IotDevicePropertyTrajectoryPath {
  name: string
  path: number[][]
}

interface TrajectoryPlayer {
  start: () => void
  pause: () => void
  resume: () => void
}

interface IotDevicePropertyTrajectoryOptions {
  deviceId: ComputedRef<string>
  property: ComputedRef<RealtimePropertyRow | null>
  timeRange: ComputedRef<TimeRange>
}

/**
 * 本会话按设备、属性标识和毫秒端点查询轨迹，只有当前代可写坐标、错误和加载状态。
 * 参数失效、停用或销毁立即清空路径并让 Session 作废旧响应；恢复只查询最新有效范围。
 * 清空路径会卸载地图和播放器，由各自组件释放地图资源。
 */
export function useIotDevicePropertyTrajectory(options: IotDevicePropertyTrajectoryOptions) {
  const { t } = useI18n()
  const request = useDeviceRequestSession(() => t('UnifiedDeviceList.loadFailed'))
  const trajectory = ref<IotDevicePropertyTrajectoryPath[]>([])
  const revision = ref(0)
  let active = true

  function clearPath() {
    request.invalidate()
    request.error.value = ''
    trajectory.value = []
    revision.value++
  }

  function queryTrajectory() {
    const property = options.property.value
    const timeRange = options.timeRange.value
    const device = options.deviceId.value
    if (!active || !device || !property?.identifier || !timeRange?.[0]?.isValid() || !timeRange[1]?.isValid()) return

    void request.run<{ result?: unknown }>(
      () => iotDeviceDetailRealApi.queryPropertyNoPaging(device, property.identifier, {
        paging: false,
        terms: [{
          column: 'timestamp',
          termType: 'btw',
          value: timeRange.map(item => item.valueOf()),
        }],
        sorts: [{ name: 'timestamp', order: 'asc' }],
      }),
      response => {
        const path = extractRows(response?.result)
          .map(resolveRowCoordinate)
          .filter((item): item is number[] => Boolean(item))
        trajectory.value = path.length ? [{ name: property.name || property.identifier, path }] : []
      },
    )
  }

  watch(
    [
      options.deviceId,
      () => options.property.value?.identifier,
      () => options.timeRange.value?.[0]?.valueOf(),
      () => options.timeRange.value?.[1]?.valueOf(),
    ],
    clearPath,
    { flush: 'sync' },
  )
  watch(revision, queryTrajectory, { immediate: true })
  function release() {
    active = false
    mapInstance.value = null
    paused.value = false
    clearPath()
  }
  onDeactivated(release)
  onScopeDispose(release)
  onActivated(() => {
    if (active) return
    active = true
    revision.value++
  })
  // === 地图与播放 ===
  // 单点只定位，多个坐标才启用轨迹播放；地图对象不做深层代理。
  const trajectoryPlayer = ref<TrajectoryPlayer | null>(null)
  const mapInstance = shallowRef<{ setZoomAndCenter?: (zoom: number, center: number[]) => void } | null>(null)
  const paused = ref(false)
  const center = computed(() => trajectory.value[0]?.path[0])
  const canAnimate = computed(() => (trajectory.value[0]?.path.length ?? 0) > 1)

  function onMapInit(instance: { setZoomAndCenter?: (zoom: number, center: number[]) => void }) {
    if (!active || !center.value) return
    mapInstance.value = instance
    focusSinglePoint()
  }

  function focusSinglePoint() {
    if (!canAnimate.value && center.value) {
      mapInstance.value?.setZoomAndCenter?.(15, center.value)
    }
  }

  function startAnimation() {
    trajectoryPlayer.value?.start()
    paused.value = false
  }

  function pauseAnimation() {
    trajectoryPlayer.value?.pause()
    paused.value = true
  }

  function resumeAnimation() {
    trajectoryPlayer.value?.resume()
    paused.value = false
  }

  watch(center, () => {
    if (!center.value) mapInstance.value = null
    paused.value = false
    focusSinglePoint()
  })
  return {
    loading: request.loading, error: request.error, trajectory, trajectoryPlayer, paused, center, canAnimate,
    onMapInit, startAnimation, pauseAnimation, resumeAnimation,
  }
}

function resolveRowCoordinate(row: unknown): number[] | undefined {
  if (!row || typeof row !== 'object') return undefined
  const source = row as Record<string, unknown>
  return [
    source.value,
    source.formatValue,
    source.originValue,
    source.numberValue,
    source.data,
    source,
  ].map(resolveCoordinate).find((item): item is number[] => Boolean(item))
}

function resolveCoordinate(source: unknown): number[] | undefined {
  if (Array.isArray(source) && source.length >= 2) {
    return createCoordinate(source[0], source[1])
  }
  if (typeof source === 'string') {
    const value = source.trim()
    if (!value) return undefined
    try {
      return resolveCoordinate(JSON.parse(value))
    } catch {
      const [lng, lat] = value.split(',').map((item) => item.trim())
      return createCoordinate(lng, lat)
    }
  }
  if (!source || typeof source !== 'object') return undefined

  const value = source as Record<string, unknown>
  const coordinate = createCoordinate(
    value.lng ?? value.lon ?? value.longitude,
    value.lat ?? value.latitude,
  )
  if (coordinate) return coordinate

  // 兼容历史记录中坐标被包装在 value、data 或 coordinates 字段的格式。
  return [
    value.coordinates,
    value.coordinate,
    value.geoPoint,
    value.location,
    value.value,
    value.formatValue,
    value.originValue,
    value.data,
  ].map(resolveCoordinate).find((item): item is number[] => Boolean(item))
}

// 避免 Number 把布尔、空白或空数组转换成假零点，保留真实的 0 与数值字符串。
function coordinateNumber(value: unknown): number {
  if (typeof value === 'number') return value
  return typeof value === 'string' && value.trim() !== '' ? Number(value.trim()) : NaN
}

function createCoordinate(lngValue: unknown, latValue: unknown): number[] | undefined {
  const lng = coordinateNumber(lngValue)
  const lat = coordinateNumber(latValue)
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
    return undefined
  }
  return [lng, lat]
}
