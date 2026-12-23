import type { CSSProperties } from 'vue'
import type { DeviceInstance } from '../typings'

/**
 * 设备详情展示纯工厂。静态页签、标签值、状态头像和布局样式均由调用方注入数据后计算，
 * 本模块不读写响应式状态，也不触碰 DOM、Store 或全局 Locale。标签仅把 undefined、null、
 * 纯空白字符串视为空，0 与 false 仍是有效值，对象在提示展示时转为 JSON 字符串。未知字段不改变内置页签条件，边端入口只由 accessProvider 白名单决定。
 */

export const DEVICE_INSTANCE_DETAIL_ROUTE_NAME = 'device/Instance/Detail'
export const EDGE_GATEWAY_ACCESS_PROVIDERS = ['agent-device-gateway', 'agent-media-device-gateway'] as const
export const DEVICE_DETAIL_STATUS_MAP: ReadonlyMap<string, string> = new Map([
  ['online', 'success'],
  ['offline', 'error'],
  ['notActive', 'warning'],
])
export const TAG_PREVIEW_COUNT = 3
export const SKELETON_TAB_COUNT = 12
export const SKELETON_TAB_FIRST_KEY = '__deviceDetailSkTab0'
export const SKELETON_TAB_LIST: ReadonlyArray<DeviceDetailTabOption> = Array.from(
  { length: SKELETON_TAB_COUNT },
  (_, index) => ({ key: `__deviceDetailSkTab${index}`, tab: '\u00A0' }),
)

export interface DeviceDetailTagOption {
  text?: string
  value?: unknown
  [key: string]: unknown
}

export interface DeviceDetailTagDataType {
  type?: string
  elements?: DeviceDetailTagOption[]
  trueText?: string
  trueValue?: unknown
  falseText?: string
  falseValue?: unknown
  [key: string]: unknown
}

export interface DeviceDetailTagItem {
  name?: string
  key?: string
  value?: unknown
  formatValue?: unknown
  dataType?: DeviceDetailTagDataType
  [key: string]: unknown
}

export interface DeviceDetailTabOption {
  key: string
  tab: string
  label?: string
  title?: string
  [key: string]: unknown
}

export interface DeviceFeatureItem {
  id?: string
  [key: string]: unknown
}

export type DeviceInstanceDetailRecord = Partial<DeviceInstance> & {
  devicePhotoUrl?: string
  features?: DeviceFeatureItem[]
}

export interface DeviceStatusWsMessage {
  payload?: {
    value?: {
      type?: string
      [key: string]: unknown
    }
    [key: string]: unknown
  }
  [key: string]: unknown
}

export type DeviceDetailTranslateFn = (key: string, params?: Record<string, unknown>) => string
export type DeviceDetailFileUrlResolver = (fileId: string) => string

// 标签格式化保留 0/false，空值只由 undefined/null/纯空白串触发。
export const formatTagValue = (item: DeviceDetailTagItem): unknown => {
  let name: string | undefined
  if (item.dataType) {
    let elements = item.dataType.elements || []
    if (item.dataType.type === 'boolean') {
      elements = [
        { text: item.dataType.trueText, value: item.dataType.trueValue },
        { text: item.dataType.falseText, value: item.dataType.falseValue },
      ]
    }
    const element = item.value !== undefined
      ? elements.find((entry) => entry.value !== undefined && entry.value === item.value)
      : undefined
    name = element?.text
  }
  return name ?? item.formatValue ?? item.value
}

export const isTagValueEmpty = (item: DeviceDetailTagItem): boolean => {
  const value = formatTagValue(item)
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
}

export const formatTagLine = (item: DeviceDetailTagItem, emptyText: string): string => {
  const label = item.name || item.key || ''
  if (isTagValueEmpty(item)) return `${label}（${emptyText}）`
  return `${label}：${formatTagValue(item)}`
}

export const formatTagTooltipValueOnly = (item: DeviceDetailTagItem, emptyText: string): string => {
  if (isTagValueEmpty(item)) return emptyText
  const value = formatTagValue(item)
  if (value !== null && typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

export const getDeviceStatusText = (
  status: string | undefined,
  t: DeviceDetailTranslateFn,
): string => {
  const key = String(status || '')
  if (key === 'online') return t('DashBoard.index.954313-11')
  if (key === 'offline') return t('DashBoard.index.954313-12')
  if (key === 'notActive') return t('DashBoard.index.954313-10')
  return ''
}

export const resolveDeviceAvatarSrc = (
  current: DeviceInstanceDetailRecord | undefined,
  avatarError: boolean,
  fallbackSrc: string,
  resolveFileUrl: DeviceDetailFileUrlResolver,
): string => {
  if (avatarError) return fallbackSrc
  const raw = current?.photoUrl || current?.devicePhotoUrl
  if (!raw) return fallbackSrc
  if (typeof raw === 'string' && (raw.startsWith('http') || raw.startsWith('data:') || raw.startsWith('/'))) return raw
  return resolveFileUrl(String(raw))
}

// 内置页签先按固定基础集合生成，再由条件工厂追加能力页签。
export const createInitDeviceDetailTabs = (t: DeviceDetailTranslateFn): DeviceDetailTabOption[] => [
  { key: 'Info', tab: t('Detail.index.957187-11') },
  { key: 'Running', tab: t('Detail.index.957187-12') },
  { key: 'Metadata', tab: t('Detail.index.957187-13') },
  { key: 'Function', tab: t('Detail.index.957187-14') },
  { key: 'Log', tab: t('Detail.index.957187-15') },
  { key: 'DeviceRelationship', tab: t('Detail.index.957187-31') },
  { key: 'DeviceDocument', tab: t('Detail.index.957187-43') },
]

export interface BuildDeviceDetailBuiltinTabsOptions {
  device?: DeviceInstanceDetailRecord
  showThreshold: boolean
  isNoCommunity: boolean
  isAdmin: boolean
  applyDashboard: boolean
  hasPermission: (permission: string) => boolean
  t: DeviceDetailTranslateFn
}

export const buildDeviceDetailBuiltinTabs = (
  options: BuildDeviceDetailBuiltinTabsOptions,
): DeviceDetailTabOption[] => {
  const device = options.device || {}
  const list = createInitDeviceDetailTabs(options.t)
  const baseKeys = list.map((item) => item.key)
  if (options.showThreshold) {
    const metadataIndex = list.findIndex((item) => item.key === 'Metadata')
    list.splice(metadataIndex + 1, 0, { key: 'AlarmConfig', tab: options.t('PropertyRules.title') })
  }
  if (options.hasPermission('rule-engine/Alarm/Log:view') && options.showThreshold) {
    list.push({ key: 'AlarmRecord', tab: options.t('Detail.index.957187-16') })
    if (options.isNoCommunity) list.push({ key: 'Invalid', tab: options.t('Detail.index.957187-29') })
  }
  if (options.hasPermission('iot-card/CardManagement:view') && options.isNoCommunity) {
    list.push({ key: 'CardManagement', tab: options.t('Detail.index.957187-17') })
  }
  if (device.features?.some((item) => item.id === 'deviceShadow-manager') && options.isNoCommunity) {
    list.push({ key: 'Shadow', tab: options.t('Detail.index.957187-18') })
  }
  if (
    options.hasPermission('device/Firmware:view')
    && device.features?.some((item) => item.id === 'supportFirmware')
    && options.isNoCommunity
  ) {
    list.push({ key: 'Firmware', tab: options.t('Detail.index.957187-19') })
  }
  if (device.protocol && !['modbus-tcp', 'opc-ua'].includes(device.protocol) && !baseKeys.includes('Diagnose')) {
    list.push({ key: 'Diagnose', tab: options.t('Detail.index.957187-20') })
  }
  if (device.features?.some((item) => item.id === 'transparentCodec') && !baseKeys.includes('Parsing')) {
    list.push({ key: 'Parsing', tab: options.t('Detail.index.957187-21') })
  }
  if (device.deviceType?.value === 'gateway' && !baseKeys.includes('ChildDevice') && !baseKeys.includes('Child')) {
    list.push({
      key: EDGE_GATEWAY_ACCESS_PROVIDERS.includes(device.accessProvider as typeof EDGE_GATEWAY_ACCESS_PROVIDERS[number]) ? 'Child' : 'ChildDevice',
      tab: options.t('Detail.index.957187-23'),
    })
  }
  if (device.features?.some((item) => item.id === 'diffMetadataSameProduct') && !baseKeys.includes('MetadataMap')) {
    list.push({ key: 'MetadataMap', tab: options.t('Detail.index.957187-25') })
  }
  if (EDGE_GATEWAY_ACCESS_PROVIDERS.includes(device.accessProvider as typeof EDGE_GATEWAY_ACCESS_PROVIDERS[number]) && !baseKeys.includes('Terminal')) {
    list.push({ key: 'Terminal', tab: options.t('Detail.index.957187-26') })
  }
  if (
    EDGE_GATEWAY_ACCESS_PROVIDERS.includes(device.accessProvider as typeof EDGE_GATEWAY_ACCESS_PROVIDERS[number])
    && options.isAdmin
    && !baseKeys.includes('VisionModel')
  ) {
    list.push({ key: 'VisionModel', tab: options.t('Detail.index.957187-44') })
  }
  if (options.applyDashboard && !list.some((item) => item.key === 'Dashboard')) {
    list.push({ key: 'Dashboard', tab: options.t('Detail.index.957187-32') })
  }
  return list
}

// 排序分两段完成：先处理 Info 后的接入入口，再聚合 Running/Diagnose/Metadata 并移除 Info。
export const orderBuiltinDeviceDetailTabs = (
  source: readonly DeviceDetailTabOption[] | undefined,
): DeviceDetailTabOption[] => {
  if (!source?.length) return source ? [...source] : []
  const infoIndex = source.findIndex((item) => item?.key === 'Info')
  if (infoIndex < 0) return source.filter((item) => item?.key !== 'Info')
  const preferredOrder = ['DeviceDetail', 'Diagnose', 'DeviceAccess']
  const movableSet = new Set(preferredOrder)
  const movable = source.filter((item) => movableSet.has(item?.key))
  if (!movable.length) return source.filter((item) => item?.key !== 'Info')
  movable.sort((a, b) => preferredOrder.indexOf(a.key) - preferredOrder.indexOf(b.key))
  const rest = source.filter((item) => !movableSet.has(item?.key))
  const nextInfoIndex = rest.findIndex((item) => item?.key === 'Info')
  if (nextInfoIndex < 0) return source.filter((item) => item?.key !== 'Info')
  const result = [...rest.slice(0, nextInfoIndex + 1), ...movable, ...rest.slice(nextInfoIndex + 1)]
  const priorityKeys = ['Running', 'Diagnose', 'Metadata']
  const prioritySet = new Set(priorityKeys)
  const byKey = new Map(result.map((item) => [item.key, item]))
  const priorityItems = priorityKeys.map((key) => byKey.get(key)).filter((item): item is DeviceDetailTabOption => !!item)
  if (priorityItems.length <= 1) return result.filter((item) => item?.key !== 'Info')
  const anchorIndex = result.findIndex((item) => prioritySet.has(item?.key))
  if (anchorIndex < 0) return result.filter((item) => item?.key !== 'Info')
  const restWithoutPriority = result.filter((item) => !prioritySet.has(item?.key))
  const nextNonPriority = result.slice(anchorIndex + 1).find((item) => !prioritySet.has(item?.key))
  const insertIndex = nextNonPriority
    ? restWithoutPriority.findIndex((item) => item?.key === nextNonPriority.key)
    : restWithoutPriority.length
  return [
    ...restWithoutPriority.slice(0, insertIndex),
    ...priorityItems,
    ...restWithoutPriority.slice(insertIndex),
  ].filter((item) => item?.key !== 'Info')
}

export const resolveDefaultDeviceDetailTabKey = (options: {
  orderedTabs: readonly DeviceDetailTabOption[]
  stateValue?: string
  requestedTab?: string
  normalizeTabKey: (value?: string) => string
}): string => {
  const keys = options.orderedTabs.map((item) => item?.key).filter((key) => !!key && key !== 'Info')
  if (!keys.length) return 'Running'
  const preferred = options.stateValue === 'online' ? 'Running' : 'Diagnose'
  const requested = options.requestedTab && options.requestedTab !== 'Info'
    ? options.normalizeTabKey(options.requestedTab)
    : undefined
  if (requested && keys.includes(requested)) return requested
  if (keys.includes(preferred)) return preferred
  if (keys.includes('Running')) return 'Running'
  return keys[0]
}

// 内容样式按处理聚合、扩展页签、仪表盘和普通详情四种边界分支返回。
export const buildDeviceDetailContentStyle = (options: {
  hasMultiProcessingSections: boolean
  isProcessingEntryActive: boolean
  hasActiveExtension: boolean
  activeTabKey: string
}): CSSProperties => {
  if (options.hasMultiProcessingSections && options.isProcessingEntryActive) {
    return { height: '100%', minHeight: '0', padding: '0 var(--space-4) var(--space-4)', overflow: 'auto' }
  }
  if (options.hasActiveExtension) return { height: '100%', minHeight: '0', padding: '0', overflow: 'auto' }
  if (options.activeTabKey === 'Dashboard') return { height: '100%', padding: '0', overflow: 'hidden' }
  return { height: '100%', padding: '24px', overflowY: 'auto' }
}
