/**
 * 本实例维护属性快照、可见键和两条推送通道。设备加载、页签或可见键变化、缓存恢复触发快照。
 * 快照优先比较有效时间，缺时间才复核每键推送序号，失败仍恢复推送。仅实时消息可更新设备状态、上报时间与遥测。
 * 停用和卸载作废快照并退订，恢复按已验收设备补查。独立通道代次允许同设备刷新复用已有订阅。
 */
import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { collectOverviewPropertyKeys } from '@device-manager-ui/utils/deviceThingModel'
import type { IotDevice } from '../types'
import type { DeviceTemplate } from '../services/device-library/types'
import type { PropertySnapshotState, RealtimePropertyRow } from '../components/device-detail/iotDeviceDetail.types'
import {
  formatApiTime, iotDeviceDetailRealApi, subscribeDeviceProperties, subscribeDeviceStatus, type DevicePropertyValue,
} from '../services/iotDeviceDetailReal.service'
import type { DetailLoad, IotDeviceDetailViewProps } from './useIotDeviceDetailSession'
import {
  buildRealtimeEventRows, buildRealtimePropertyRows, collectDeviceRealtimePropertyKeys,
  mapStatePayloadToStatus, normalizeRealtimePropertyValue, serializeRealtimePropertyValue,
} from './iotDeviceDetailPresentation'

interface RealtimeOptions {
  props: IotDeviceDetailViewProps
  device: Ref<IotDevice | null>
  productTemplate: Ref<DeviceTemplate | null>
  activeTab: Ref<string>
  dataInnerTab: Ref<string>
  initializing: Ref<boolean>
  hasCustomContent: () => boolean
  currentLoad: () => DetailLoad
  isCurrentLoad: (context: DetailLoad) => boolean
  isSameAcceptedIdentity: () => boolean
}

type SnapshotItem = { data?: { timeString?: string; timestamp?: number; value?: DevicePropertyValue } }

function statusUpdate(device: IotDevice, payload: { timestamp?: number }) {
  const status = mapStatePayloadToStatus(payload)
  if (!status) return device
  const timestamp = payload?.timestamp
  return {
    ...device, status, connectionStatus: status, lastSeen: formatApiTime(timestamp, device.lastSeen),
    ...(typeof timestamp === 'number' && Number.isFinite(timestamp) ? {
      lastSeenTimestamp: timestamp,
      ...(status === 'online' ? { onlineAt: timestamp } : status === 'offline' ? { offlineAt: timestamp } : {}),
    } : {}),
  }
}

function olderThan(value: DevicePropertyValue, previous?: DevicePropertyValue) {
  const incoming = value.timestamp, existing = previous?.timestamp
  return typeof incoming === 'number' && Number.isFinite(incoming)
    && typeof existing === 'number' && Number.isFinite(existing) && incoming < existing
}

function mergeSnapshot(items: SnapshotItem[], values: Record<string, DevicePropertyValue>,
  before: ReadonlyMap<string, number>, revisions: ReadonlyMap<string, number>) {
  const merged = { ...values }
  for (const item of items) {
    const data = item?.data
    const key = data?.value?.property
    if (!key) continue
    const next = { timeString: data.timeString, timestamp: data.timestamp, ...data.value, property: key }
    const oldTime = merged[key]?.timestamp, newTime = next.timestamp
    if (typeof oldTime === 'number' && Number.isFinite(oldTime) && typeof newTime === 'number' && Number.isFinite(newTime)) {
      if (newTime <= oldTime) continue
    } else if (before.get(key) !== revisions.get(key)) continue
    merged[key] = next
  }
  return merged
}

function telemetryUpdate(current: IotDevice, value: NonNullable<ReturnType<typeof normalizeRealtimePropertyValue>>): IotDevice {
  const { property, timestamp, timeString } = value
  const dated = typeof timestamp === 'number' && Number.isFinite(timestamp)
  if (!dated && !current.telemetry?.length) return current
  return {
    ...current,
    ...(dated ? { lastReportAt: Math.max(current.lastReportAt ?? timestamp, timestamp) } : {}),
    ...(current.telemetry?.length ? { telemetry: current.telemetry.map(point => point.key === property ? {
      ...point, value: serializeRealtimePropertyValue(value.value), unit: undefined, updatedAt: timeString, status: 'normal' as const,
    } : point) } : {}),
  }
}

// Suspense 退出中的属性表只保留行标识，移除上报值、时间与写权限，不能再从旧设备取数。
function placeholderRows(keys: string[]): RealtimePropertyRow[] {
  return keys.map(id => ({
    id, identifier: id, name: id, value: '--', hasValue: false, dataType: 'string', accessMode: 'none',
    writable: false, updatedAt: '--', groupId: '', groupName: '', description: '', tone: 'stale',
  }))
}

function overviewRows(properties: RealtimePropertyRow[], keys: string[]) {
  const rows = new Map(properties.map(item => [item.identifier, item]))
  return keys.map(key => rows.get(key)).filter((item): item is RealtimePropertyRow => !!item)
}

export function useIotDeviceDetailRealtime(options: RealtimeOptions) {
  const { device, productTemplate, props, currentLoad, isCurrentLoad, hasCustomContent } = options
  const { t } = useI18n()
  const realtimeActive = ref(true)
  const values = ref<Record<string, DevicePropertyValue>>({})
  const propertyPageKeys = ref<string[]>([])
  const knownKeys = computed(() => collectDeviceRealtimePropertyKeys(device.value, productTemplate.value))
  const overviewKeys = computed(() => collectOverviewPropertyKeys(device.value?.thingModelMetadata))
  const activeKeys = computed(() => options.activeTab.value === 'overview' ? overviewKeys.value
    : options.activeTab.value === 'data' && options.dataInnerTab.value === 'property' ? propertyPageKeys.value : [])
  const signature = computed(() => JSON.stringify([props.embedded?.panel, activeKeys.value]))
  let requestedSelection: string | undefined, appliedSelection: string | undefined
  const keyRevisions = new Map<string, number>()
  // 物模型会先于快照渲染，未完成查询的键不能被当成未上报。
  const snapshotStates = ref(new Map<string, 'ready' | 'error'>())
  function propertySnapshotState(row: RealtimePropertyRow): PropertySnapshotState {
    if (row.hasValue || row.value !== '--' || (device.value && !device.value.productKey)) return 'ready'
    // 深链进入事件/功能/追踪子页时不会创建属性快照查询；这些属性不能显示为永久 loading。
    if (!activeKeys.value.includes(row.identifier)) return 'ready'
    return snapshotStates.value.get(row.identifier) ?? 'loading'
  }
  const retiringRows = shallowRef<RealtimePropertyRow[]>([])
  const realtimeProperties = computed(() => device.value ? buildRealtimePropertyRows(device.value, productTemplate.value, values.value, {
    noReport: t('IotDeviceDetail.detail.noReport'), defaultGroup: t('IotDeviceDetail.detail.defaultGroup'),
  }) : retiringRows.value)
  const overviewRealtimeProperties = computed(() => overviewRows(realtimeProperties.value, overviewKeys.value))
  const realtimeEvents = computed(() => buildRealtimeEventRows(device.value))
  let disposed = false, snapshotVersion = 0
  let statusGeneration = 0, propertyGeneration = 0
  let statusKey = '', propertyKey = ''
  let statusSubscription: ReturnType<typeof subscribeDeviceStatus>
  let propertySubscription: ReturnType<typeof subscribeDeviceProperties>

  function mergeRealtimePropertyValue(value: DevicePropertyValue) {
    const normalized = normalizeRealtimePropertyValue(value, knownKeys.value, t('IotDeviceDetail.detail.noReport'))
    const current = device.value
    if (!normalized || !current || !canSubscribe()) return
    const { property } = normalized
    if (olderThan(normalized, values.value[property])) return
    keyRevisions.set(property, (keyRevisions.get(property) ?? 0) + 1)
    values.value = { ...values.value, [property]: normalized }
    device.value = telemetryUpdate(current, normalized)
  }

  function clearStatus() {
    statusGeneration++
    statusSubscription?.unsubscribe?.()
    statusSubscription = undefined
    statusKey = ''
  }
  function clearProperties() {
    propertyGeneration++
    propertySubscription?.unsubscribe?.()
    propertySubscription = undefined
    propertyKey = ''
  }
  function clearRealtimeSubscriptions() {
    snapshotVersion++
    requestedSelection = appliedSelection = undefined
    clearStatus()
    clearProperties()
  }
  const canSubscribe = () => !disposed && realtimeActive.value && options.isSameAcceptedIdentity()
    && (!props.embedded || props.embedded.panel === 'data')

  function startRealtimeSubscriptions(context: DetailLoad) {
    const current = device.value
    if (!canSubscribe() || !isCurrentLoad(context) || current?.id !== context.deviceId) return
    const properties = hasCustomContent() ? [] : activeKeys.value
    const productId = current.productKey || ''
    const isCurrentDevice = () => canSubscribe() && device.value?.id === current.id
      && currentLoad().projectId === context.projectId
    if (statusKey !== current.id) {
      clearStatus()
      statusKey = current.id
      const generation = statusGeneration
      statusSubscription = subscribeDeviceStatus(current.id, payload => {
        if (generation === statusGeneration && isCurrentDevice() && device.value) device.value = statusUpdate(device.value, payload)
      })
    }
    const key = JSON.stringify([current.id, productId, properties])
    if (propertyKey === key) return
    clearProperties()
    propertyKey = key
    if (properties.length && productId) {
      const generation = propertyGeneration
      propertySubscription = subscribeDeviceProperties(current.id, productId, properties, value => {
        if (generation === propertyGeneration && isCurrentDevice()) mergeRealtimePropertyValue(value)
      })
    }
  }

  // 即便切到无属性的面板也必须淘汰在途快照，否则旧响应会在离开数据页后恢复推送。
  async function refreshRealtime(context: DetailLoad) {
    if (!isCurrentLoad(context) || !realtimeActive.value || disposed) return
    const current = device.value
    if (!canSubscribe() || !current || current.id !== context.deviceId) return clearRealtimeSubscriptions()
    const capturedSelection = signature.value
    requestedSelection = capturedSelection
    const version = ++snapshotVersion, properties = activeKeys.value
    const valid = () => canSubscribe() && isCurrentLoad(context) && version === snapshotVersion
      && device.value?.id === current.id && signature.value === capturedSelection
    if (!hasCustomContent() && properties.length && current.productKey) {
      for (const key of properties) snapshotStates.value.delete(key)
      const before = new Map(keyRevisions)
      let response
      try {
        response = await iotDeviceDetailRealApi.queryDashboard([{
          dashboard: 'device', object: current.productKey, measurement: 'properties', dimension: 'history',
          params: { deviceId: current.id, history: 1, properties },
        }])
      } catch { response = undefined }
      if (!valid()) return
      if (response?.success === false || !Array.isArray(response?.result)) {
        for (const key of properties) snapshotStates.value.set(key, 'error')
        requestedSelection = appliedSelection = undefined
        return startRealtimeSubscriptions(context)
      }
      values.value = mergeSnapshot(response.result, values.value, before, keyRevisions)
      for (const key of properties) snapshotStates.value.set(key, 'ready')
    }
    appliedSelection = capturedSelection
    startRealtimeSubscriptions(context)
  }

  function retryPropertySnapshot(identifier: string) {
    if (!activeKeys.value.includes(identifier) || snapshotStates.value.get(identifier) !== 'error') return
    snapshotStates.value.delete(identifier)
    void refreshRealtime(currentLoad())
  }

  function resetRealtimeValues(retiring = false, incoming?: IotDevice) {
    retiringRows.value = retiring ? placeholderRows(realtimeProperties.value.map(row => row.identifier)) : []
    keyRevisions.clear()
    snapshotStates.value.clear()
    values.value = {}
    // 换产品时同名行仍可见，表格可能不会重新派发可见键，只保留新定义实际存在的键。
    const keys = new Set(collectDeviceRealtimePropertyKeys(incoming ?? null, null))
    propertyPageKeys.value = propertyPageKeys.value.filter(key => keys.has(key))
  }
  function pauseRealtime() {
    realtimeActive.value = false
    clearRealtimeSubscriptions()
  }
  function resumeRealtime(context: DetailLoad) {
    realtimeActive.value = true
    return refreshRealtime(context)
  }
  function syncPendingSelection(context: DetailLoad) {
    if (!canSubscribe() || options.initializing.value || hasCustomContent()) return
    if (signature.value !== appliedSelection && signature.value !== requestedSelection) return refreshRealtime(context)
  }
  watch(signature, selection => {
    // 已应用 A、在途 B 时切回 A 也要淘汰 B，不能仅凭 appliedSelection 跳过。
    if (selection === requestedSelection || hasCustomContent()) return
    if (options.initializing.value) requestedSelection = undefined
    else void refreshRealtime(currentLoad())
  })
  onScopeDispose(() => {
    disposed = true
    pauseRealtime()
  })
  return {
    view: { realtimeProperties, overviewRealtimeProperties, realtimeEvents, mergeRealtimePropertyValue, propertySnapshotState, retryPropertySnapshot,
      setPropertyPageRealtimeKeys(keys: string[]) { propertyPageKeys.value = keys } },
    values, realtimeActive, syncPendingSelection, resetRealtimeValues, refreshRealtime, clearRealtimeSubscriptions, pauseRealtime, resumeRealtime,
  }
}
