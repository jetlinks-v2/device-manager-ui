/**
 * 每个详情实例持有自己的设备、工作台、标签写入和命令结果。独立页按路由加载，
 * 嵌入面板复用宿主定义，权限身份变化、元数据通知和保存按需刷新。
 * 主加载代次与项目、设备共同限定写回范围。KeepAlive 停用暂停推送，激活按身份恢复，
 * 作用域销毁时本实例撤销订阅、事件监听和仍由自己持有的旧物模型上下文。
 */
import { computed, nextTick, onActivated, onDeactivated, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore, useMenuStore, useSystemStore } from '@jetlinks-web-core/store'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import { EventEmitter, onlyMessage } from '@jetlinks-web/utils'
import useClipboard from 'vue-clipboard3'
import { findStoredTag, getTagKey, hasTagValue, mergeTagDefinitions, formatTagValue, type DeviceTag } from '../components/device-detail/tags/tagEditor'
import {
  deleteDevice_api,
  deployDevice_api,
  undeployDevice_api,
} from '@device-manager-ui/api/device'
import { useIotDeviceParentLink } from './useIotDeviceParentLink'
import { useDeviceLibrary } from './useDeviceLibrary'
import { useIotDataAccessRefresh } from './useIotDataAccessRefresh'
import { buildIotDeviceListPath, resolveIotProjectId } from './useIotDeviceRouting'
import { getIotDeviceConnectionStatus } from './useIotDeviceStatus'
import type { DeviceTemplate } from '../services/device-library/types'
import { iotDeviceService } from '../services/iotDevice.service'
import { mapApiDevice } from '../services/adapters/iotDeviceApiAdapter'
import {
  extractRows,
  formatApiTime,
  iotDeviceDetailRealApi,
  subscribeDeviceProperties,
  subscribeDeviceStatus,
  type DevicePropertyValue,
} from '../services/iotDeviceDetailReal.service'
import type {
  IotDevice,
  IotDeviceCommandDefinition,
  IotDeviceCommandExecution,
  IotDeviceHealthDiagnosis,
  IotDeviceTodo,
  IotDeviceWorkbench,
  IotTelemetryPoint,
} from '../types'
import type {
  IotDeviceLibraryConnectionHealthRule,
  IotDeviceLibraryThingModelProperty,
} from '../deviceLibrary.types'
import type {
  RealtimeAccessMode,
  RealtimeEventRow,
  RealtimePropertyRow,
} from '../components/device-detail/iotDeviceDetail.types'
import {
  buildThingModelDefinitionFromMetadata,
  buildTemplateHealthConfigFromTemplate,
  buildThingModelDefinitionFromTemplate,
} from '@device-manager-ui/views/device/shared/standard-model/standardModelMappers'
import { useDeviceDetailTabs } from './useDeviceDetailTabs'
import { useDeviceDetailPermissions } from './useDeviceDetailPermissions'
import { useDeviceListProvider } from './useDeviceListProvider'
import { normalizeDeviceDetailTab, type DeviceDetailTab } from './deviceDetailTabs'
import { deviceProcessingEntry, deviceProcessingEntryKey, getDeviceProcessingSections, resolveDeviceProcessingEntry } from '../../components/deviceProcessingTabs'
import type { UnwrapRef } from 'vue'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import type { DeviceInstance } from '@device-manager-ui/views/device/Instance/typings'
import { collectOverviewPropertyKeys, isKeyMetricProperty } from '@device-manager-ui/utils/deviceThingModel'

/** 嵌入面板由宿主提供设备定义与权限，保存后通知宿主更新。 */
export interface IotDeviceDetailViewProps {
  embedded?: {
    deviceId: string
    deviceDetail?: Partial<DeviceInstance>
    panel: 'thing-model' | 'data' | 'property-rules' | 'alarm' | 'documents'
    updatePermission: boolean
  }
}

const IOT_DEVICE_DETAIL_ROUTE_NAMES = new Set([
  'iot-user-device-list/Detail',
  'iot-user/device/list/Detail',
])

/**
 * 兼容旧详情摘要的简写与完整提示。占位符不参与去重或计数，最近活动时间不替代属性上报时间。
 * 新版头部直接编辑绑定关系，无需为每个详情实例创建这五个计算属性。
 */
export function formatDeviceDetailSummary(
  device: Partial<Pick<IotDevice, 'areaBindings' | 'area' | 'groupBindings' | 'groupName' | 'lastSeen'>>,
  translate: (key: string, params?: Record<string, string | number>) => string,
) {
  const separator = translate('IotDeviceList.presentation.separator')
  function summarize(values: (string | undefined)[]) {
    const items = [...new Set(values.map(value => String(value ?? '').trim())
      .filter(value => value && !['--', '未分组', '未设置位置'].includes(value)))]
    const visible = items.slice(0, 2).join(separator) || translate('comm.table.empty')
    return {
      text: items.length > 2 ? translate('IotDeviceDetail.detail.moreItems', { value: visible, count: items.length }) : visible,
      full: items.join(separator) || visible,
    }
  }
  const region = summarize([...(device.areaBindings ?? []).map(item => item.area), device.area])
  const group = summarize([...(device.groupBindings ?? []).map(item => item.name), device.groupName])
  const lastSeen = device.lastSeen?.trim()
  return {
    regionText: region.text,
    regionFullText: region.full,
    businessGroupText: group.text,
    businessGroupFullText: group.full,
    lastSeenText: lastSeen && lastSeen !== '--' ? lastSeen : translate('IotDeviceDetail.detail.notReported'),
  }
}

/** 编排设备详情的加载、订阅、路由和用户操作；展示区块只消费状态与动作。 */
export function useIotDeviceDetailView(props: IotDeviceDetailViewProps = {}, onEmbeddedMetadataChanged?: () => void) {
  type DataInnerTab = 'property' | 'event' | 'function' | 'trace'

  // === 1. 设备身份与主加载 ===
  const route = useRoute()
  const deviceMenu = useMenuStore()
  const auth = useAuthStore()
  const system = useSystemStore()
  const router = useRouter()
  const { t: $t } = useI18n()
  const { toClipboard } = useClipboard()

  const projectId = computed(() => resolveIotProjectId(route))
  const deviceId = computed(() => {
    if (props.embedded) return props.embedded.deviceId

    // 产品和统一设备详情共享 :id；切换路由时旧详情还未卸载，不能把产品 ID 作为设备 ID 加载。
    const isDeviceDetailRoute = route.matched.some(record => IOT_DEVICE_DETAIL_ROUTE_NAMES.has(String(record.name || '')))
    return isDeviceDetailRoute ? String(route.params.deviceId ?? route.params.id ?? '') : ''
  })
  // 独立详情按设备 ID 重建；Suspense 保留的旧实例不能跟随新路由继续加载。
  const standaloneDeviceId = props.embedded ? undefined : deviceId.value
  const realtimeActive = ref(true)
  let acceptedLoadIdentity = ''
  let statusSubscriptionGeneration = 0, propertySubscriptionGeneration = 0
  let disposed = false
  let loadVersion = 0
  let snapshotVersion = 0
  // 进入异步边界前一次性冻结项目、设备和加载代次，同 ID 的再次加载也会淘汰旧结果。
  const currentLoad = () => ({ version: loadVersion, projectId: projectId.value, deviceId: deviceId.value })
  type DetailLoad = ReturnType<typeof currentLoad>
  const isCurrentLoad = (context: DetailLoad) => !disposed && context.version === loadVersion
    && context.projectId === projectId.value && context.deviceId === deviceId.value
    && (Boolean(props.embedded) || context.deviceId === standaloneDeviceId)
  // 重载允许新操作立即发起，旧请求的 finally 不能释放新会话的锁。
  function beginLoad() {
    loadVersion++
    invalidateActions()
    return currentLoad()
  }

  const device = ref<IotDevice | null>(null)
  const parentDeviceLink = useIotDeviceParentLink(device)
  const instanceStore = useInstanceStore()
  let syncedMetadataCurrent: typeof instanceStore.current | undefined
  const provider = useDeviceListProvider(device)
  const detailContent = computed(() => props.embedded ? undefined : provider.value?.detailContent)
  const detailContentRef = ref<{ refresh?: () => Promise<void> }>()
  const initializing = ref(true)
  const extensionTabs = useDeviceDetailTabs(device)
  const canDeviceAction = useDeviceDetailPermissions(device)
  const canInlineEditDeviceMetadata = computed(() => canDeviceAction('update') && !provider.value?.editRoute)
  // 物模型编辑与详情头部“编辑”共用同一授权规则，避免物联旧菜单缺少按钮 id 时出现权限分叉。
  const deviceUpdatePermission = computed(() => props.embedded?.updatePermission ?? canDeviceAction('update'))
  const workbench = ref<IotDeviceWorkbench | null>(null)
  const healthDiagnosis = ref<IotDeviceHealthDiagnosis | null>(null)
  const deviceCommands = ref<IotDeviceCommandDefinition[]>([])
  const commandExecution = ref<IotDeviceCommandExecution | null>(null)
  const commandBusy = ref(false)
  const deviceLibrary = useDeviceLibrary()

  const todoHandlerOpen = ref(false)
  const handlingTodo = ref<IotDeviceTodo | null>(null)
  const todoBusyId = ref('')
  const ruleInfoOpen = ref(false)
  const activeRuleTodo = ref<IotDeviceTodo | null>(null)
  const savingTags = ref(false)
  const tagEditorOpen = ref(false)
  const tagsListRef = ref<HTMLElement | null>(null)
  const tagsExpanded = ref(false)
  const tagsOverflow = ref(false)
  const actionBusyId = ref('')
  const actionKind = ref<'toggle' | 'delete' | ''>('')
  const actionError = ref('')

  const realtimePropertyValues = ref<Record<string, DevicePropertyValue>>({})
  const realtimeStatusSubscription = shallowRef<ReturnType<typeof subscribeDeviceStatus>>()
  const realtimePropertySubscription = shallowRef<ReturnType<typeof subscribeDeviceProperties>>()
  const realtimeStatusSubscriptionKey = ref('')
  const realtimePropertySubscriptionKey = ref('')
  const childDeviceCount = ref(0)
  const propertyPageRealtimeKeys = ref<string[]>([])

  // === 2. Tab 导航 ===
  // 嵌入面板服从宿主，独立页保留旧深链。一级入口聚合规则和指标，URL 仍记录叶子页签。
  const DATA_TAB_KEYS: DataInnerTab[] = ['property', 'event', 'function', 'trace']

  function normalizeDataInnerTab(value: unknown): DataInnerTab {
    return typeof value === 'string' && DATA_TAB_KEYS.includes(value as DataInnerTab) ? value as DataInnerTab : 'property'
  }

  const dataInnerTab = computed<DataInnerTab>(() => {
    if (props.embedded) return 'property'
    if (activeTab.value !== 'data') return 'property'
    if (route.query.tab === 'commands' || route.query.tab === 'function') return 'function'
    return normalizeDataInnerTab(route.query.sub)
  })

  const activeTab = computed<DeviceDetailTab>(() => {
    const tab = props.embedded?.panel ?? (['advanced', 'records'].includes(String(route.query.tab)) && route.query.sub === 'threshold'
      ? 'property-rules' : normalizeDeviceDetailTab(route.query.tab, extensionTabs.value))
    return tab === 'property-rules' && !system.showThreshold ? 'overview' : tab
  })
  const activeExtension = computed(() => extensionTabs.value.find(tab => tab.key === activeTab.value))
  const processingSections = computed(() => getDeviceProcessingSections('property-rules', system.showThreshold, extensionTabs.value.some(tab => tab.key === 'metrics')))
  const primaryActiveTab = computed(() => deviceProcessingEntryKey(activeTab.value, processingSections.value))

  function setPrimaryTab(tab: string) {
    const leaf = resolveDeviceProcessingEntry(tab, processingSections.value)
    if (leaf && primaryActiveTab.value !== tab) setActiveTab(leaf)
  }

  function setActiveTab(tab: DeviceDetailTab) {
    if (normalizeDeviceDetailTab(tab, extensionTabs.value) !== tab) return
    const nextQuery: Record<string, string> = {
      ...route.query,
      tab,
    } as Record<string, string>

    if (tab === 'access') nextQuery.sub = 'connection'
    else delete nextQuery.sub
    router.replace({ query: nextQuery })
  }

  function openEditDrawer() {
    if (!canDeviceAction('update')) return
    actionError.value = ''
    const editRoute = provider.value?.editRoute
    const currentDeviceId = device.value?.id
    if (editRoute && currentDeviceId) {
      // 业务设备沿用自身已发布的编辑页，避免把媒体接入配置降级成通用 IoT 抽屉。
      deviceMenu.jumpPage(editRoute, {
        params: { id: currentDeviceId },
        query: { id: currentDeviceId },
      })
      return
    }
  }

  function backToDeviceList() {
    // 返回必须沿用进入详情的菜单根路径，避免物联详情回落到资源中心。
    void router.push({
      path: buildIotDeviceListPath(projectId.value, route),
      query: route.query,
    })
  }

  const canOpenProductDetail = computed(() => Boolean(
    device.value?.productId || device.value?.productKey,
  ) && auth.hasPermission('device/Product:view'))

  async function copyDeviceId() {
    if (!device.value?.id) return
    await toClipboard(device.value.id)
    onlyMessage($t('IotDeviceDetail.accessDetail.copied'))
  }

  function openProductDetail() {
    const productId = device.value?.productId || device.value?.productKey
    if (!productId || !canOpenProductDetail.value) return
    deviceMenu.jumpPage('device/Product/Detail', { params: { id: productId } })
  }

  async function toggleDeviceEnabled() {
    const current = device.value
    if (!current?.id || !canDeviceAction(isDeviceDisabled.value ? 'enable' : 'disable')) return
    actionError.value = ''
    actionBusyId.value = current.id
    actionKind.value = 'toggle'
    try {
      if (isDeviceDisabled.value) {
        await deployDevice_api(current.id)
        onlyMessage($t('IotDeviceDetail.detail.enabledMessage', { name: current.name }))
      } else {
        await undeployDevice_api(current.id)
        onlyMessage($t('IotDeviceDetail.detail.disabledMessage', { name: current.name }))
      }
      await loadAll()
    } catch (error) {
      actionError.value = error instanceof Error ? error.message : $t('IotDeviceDetail.detail.updateStatusFailed')
      onlyMessage(actionError.value, 'error')
    } finally {
      actionBusyId.value = ''
      actionKind.value = ''
    }
  }

  async function confirmDeleteDevice() {
    const current = device.value
    if (!current?.id || !canDeviceAction('delete')) return
    actionError.value = ''
    if (!isDeviceDisabled.value) {
      actionError.value = $t('IotDeviceDetail.detail.disableBeforeDelete')
      return
    }
    actionBusyId.value = current.id
    actionKind.value = 'delete'
    try {
      await deleteDevice_api(current.id)
      onlyMessage($t('IotDeviceDetail.detail.deletedMessage', { name: current.name }))
      backToDeviceList()
    } catch (error) {
      actionError.value = error instanceof Error ? error.message : $t('IotDeviceDetail.detail.deleteFailed')
      onlyMessage(actionError.value, 'error')
    } finally {
      actionBusyId.value = ''
      actionKind.value = ''
    }
  }

  function displayText(value?: string | null) {
    return value && String(value).trim() ? String(value) : '--'
  }

  const deviceNameText = computed(() => displayText(device.value?.name))
  const deviceSnText = computed(() => displayText(device.value?.identifier || device.value?.id))
  const productNameText = computed(() => displayText(productTemplate.value?.name || device.value?.productName))
  const deviceTypeText = computed(() => {
    const value = device.value?.deviceTypeValue || device.value?.deviceType
    if (value === 'gateway') return $t('IotDeviceList.deviceType.gateway')
    if (value === 'childrenDevice') return $t('IotDeviceList.deviceType.childrenDevice')
    if (value === 'device') return $t('IotDeviceList.deviceType.device')
    return displayText(device.value?.deviceType)
  })
  const isDeviceDisabled = computed(() => device.value ? getIotDeviceConnectionStatus(device.value) === 'disabled' : false)

  const productTemplate = computed(() => {
    if (!device.value?.productKey) return null
    // 优先按产品标识匹配，旧设备信息再按产品名称兼容查找。
    return (deviceLibrary.devices.value.find(item => item.id === device.value?.productKey)
      ?? deviceLibrary.devices.value.find(item => item.name === device.value?.productName)
      ?? null) as DeviceTemplate | null
  })

  const isGatewayDevice = computed(() => device.value?.deviceTypeValue === 'gateway')

  // === 3. 标签草稿与保存 ===
  // 编辑器独占草稿，宿主只提交有效值或已落库的删除记录。保存期间若切换身份，不刷新新设备。
  const thingModelTags = computed<DeviceTag[]>(() => {
    const definitions = device.value?.thingModelMetadata?.tags || []
    const values = device.value?.thingModelTags || []
    return mergeTagDefinitions(definitions, values)
  })

  function formatTagTooltipValueOnly(item: DeviceTag) {
    const value = formatTagValue(item)
    if (!hasTagValue(value)) return $t('IotDeviceDetail.detail.unset')
    if (value !== null && typeof value === 'object') return JSON.stringify(value)
    return String(value)
  }

  function updateTagsOverflow() {
    void nextTick(() => {
      const el = tagsListRef.value
      if (!el) {
        tagsOverflow.value = false
        return
      }
      tagsOverflow.value = el.scrollHeight > 26
      if (!tagsOverflow.value) tagsExpanded.value = false
    })
  }

  function toggleTagsExpanded() {
    tagsExpanded.value = !tagsExpanded.value
    void nextTick(updateTagsOverflow)
  }

  async function saveTags(tags: DeviceTag[]): Promise<boolean> {
    if (!device.value?.id || savingTags.value || !canDeviceAction('update')) return false
    const savedDeviceId = device.value.id
    const savedProjectId = projectId.value
    savingTags.value = true
    try {
      const tagsToSave = tags.filter((tag) => getTagKey(tag) && hasTagValue(tag.value))
      const tagsToDelete = tags.filter((tag) => getTagKey(tag) && !hasTagValue(tag.value))
        .map(tag => findStoredTag(device.value?.thingModelTags || [], tag)).filter((tag): tag is DeviceTag => !!tag)
      if (tagsToSave.length) {
        await iotDeviceDetailRealApi.saveTags(savedDeviceId, tagsToSave)
      }
      if (tagsToDelete.length) {
        await Promise.all(tagsToDelete.map((tag) => iotDeviceDetailRealApi.deleteTag(savedDeviceId, String(tag.id))))
      }
      if (tagsToSave.length || tagsToDelete.length) {
        if (disposed || savedDeviceId !== deviceId.value || savedProjectId !== projectId.value) return false
        onlyMessage($t('IotDeviceDetail.detail.saveSuccess'))
        const context = beginLoad()
        await loadDevice(context)
        if (isCurrentLoad(context) && detailContent.value) await detailContentRef.value?.refresh?.()
      }
      if (disposed || savedDeviceId !== deviceId.value || savedProjectId !== projectId.value) return false
      tagEditorOpen.value = false
      return true
    } finally {
      savingTags.value = false
    }
  }

  function canRemoveTag(tag: DeviceTag) {
    return canDeviceAction('update') && !!findStoredTag(device.value?.thingModelTags || [], tag)
  }

  /** 仅清除设备已保存的值，产品标签定义保留供再次填写。 */
  function removeTag(tag: DeviceTag): Promise<boolean> {
    const stored = findStoredTag(device.value?.thingModelTags || [], tag)
    return stored ? saveTags([{ ...stored, value: '' }]) : Promise.resolve(false)
  }

  const thingModelDefinition = computed(() => {
    const metadata = device.value?.thingModelMetadata
    if (metadata && (
      metadata.properties?.length
      || metadata.events?.length
      || metadata.functions?.length
      || metadata.tags?.length
    )) {
      return buildThingModelDefinitionFromMetadata(metadata)
    }
    return buildThingModelDefinitionFromTemplate(productTemplate.value)
  })

  function isNumericPoint(point: IotTelemetryPoint): boolean {
    if (!point.unit) return false
    return !Number.isNaN(Number(point.value))
  }

  const deviceTodos = computed(() => {
    const todos = workbench.value?.todos ?? []
    return todos.filter((todo) => todo.deviceIds.includes(deviceId.value))
  })

  const activeRuleRows = computed(() => {
    if (!device.value || !activeRuleTodo.value) return []
    if (activeRuleTodo.value.actionKind === 'verify-alarm') return device.value.rules
    if (activeRuleTodo.value.actionKind === 'adjust-rule') {
      const suggestedRules = device.value.rules.filter((rule) => rule.status === '建议调整')
      return suggestedRules.length ? suggestedRules : device.value.rules
    }
    return []
  })

  const ruleInfoTitle = computed(() => activeRuleTodo.value ? $t('IotDeviceDetail.detail.relatedRules') : $t('IotDeviceDetail.detail.ruleInfo'))
  const ruleInfoSub = computed(() => activeRuleTodo.value?.title ?? '')

  const dataPointByKey = computed(() => {
    const map = new Map<string, any>()
    for (const property of device.value?.thingModelMetadata?.properties ?? []) {
      if (property.id) map.set(property.id, property)
    }
    for (const point of productTemplate.value?.dataPoints ?? []) {
      if (point.key && !map.has(point.key)) {
        map.set(point.key, {
          id: point.key,
          name: point.name,
          description: point.desc,
          isKeyMetric: point.isKeyMetric,
          expands: (point as any).expands,
          valueType: { type: point.kind === 'status' ? 'enum' : point.kind },
        })
      }
    }
    return map
  })

  const realtimeProperties = computed<RealtimePropertyRow[]>(() => {
    const source = device.value?.thingModelMetadata?.properties?.length
      ? (device.value.thingModelMetadata.properties || []).map((property: any) => {
          const current = realtimePropertyValues.value[property.id] || {}
          return {
            key: property.id,
            name: property.name || property.id,
            value: current.formatValue ?? current.value ?? '--',
            unit: formatPropertyUnit(property.valueType),
            status: current.property ? 'normal' : device.value?.status === 'online' ? 'stale' : 'stale',
            updatedAt: current.timeString || formatApiTime(current.timestamp, $t('IotDeviceDetail.detail.noReport')),
            hint: property.description || '',
          } as IotTelemetryPoint
        })
      : (device.value?.telemetry ?? [])

    return source.map((point) => {
      const template = dataPointByKey.value.get(point.key)
      const valueType = template?.valueType?.type || template?.kind || 'string'
      const numeric = ['int', 'long', 'float', 'double', 'number'].includes(valueType) || isNumericPoint(point)
      const typeList = normalizePropertyAccessTypes(template?.expands?.type)
      const readable = typeList.includes('read')
      const writable = typeList.includes('write')
      const accessMode: RealtimeAccessMode = writable && readable ? 'readwrite' : writable ? 'write' : readable ? 'read' : 'none'
      return {
        id: point.key,
        name: template?.name || point.name,
        identifier: point.key,
        value: serializeRealtimePropertyValue(point.value),
        rawValue: realtimePropertyValues.value[point.key]?.value,
        hasValue: Object.prototype.hasOwnProperty.call(realtimePropertyValues.value[point.key] || {}, 'value'),
        unit: formatPropertyUnit(template?.valueType ?? point.unit),
        dataType: numeric ? 'number' : valueType,
        valueType: template?.valueType,
        accessMode,
        writable,
        updatedAt: point.updatedAt,
        // 趋势去重使用原始毫秒时间，避免同一秒内的多次上报互相覆盖。
        timestamp: realtimePropertyValues.value[point.key]?.timestamp,
        groupId: template?.expands?.groupId || '__default__',
        groupName: template?.expands?.groupName || $t('IotDeviceDetail.detail.defaultGroup'),
        description: template?.description ?? template?.desc ?? point.hint,
        tone: point.status,
        expands: template?.expands,
        sourceSemanticTypes: Array.isArray(template?.sourceSemanticTypes)
          ? template.sourceSemanticTypes.filter((item: unknown): item is string => typeof item === 'string')
          : undefined,
        metricEnabled: ['number', 'string', 'boolean', 'enum'].includes(numeric ? 'number' : template?.kind === 'status' ? 'enum' : template?.kind ?? 'string'),
        focused: isKeyMetricProperty(template),
      }
    })
  })

  function formatPropertyUnit(unit: any): string | undefined {
    if (!unit) return undefined
    if (typeof unit === 'string') return unit
    if (unit.unitName || unit.unitText || unit.unitLabel) return unit.unitName || unit.unitText || unit.unitLabel
    const unitValue = unit.unit
    if (unitValue && typeof unitValue === 'object') {
      return unitValue.name || unitValue.text || unitValue.label || unitValue.symbol || unitValue.id || undefined
    }
    if (typeof unitValue === 'string') return unitValue
    return unit.name || unit.text || unit.label || unit.symbol || unit.id || undefined
  }

  function normalizePropertyAccessTypes(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((item) => String(item))
    if (typeof value === 'string') return value.split(',').map((item) => item.trim()).filter(Boolean)
    return []
  }

  const realtimePropertyKeys = computed(() => {
    const keys = new Set<string>()
    for (const property of device.value?.thingModelMetadata?.properties ?? []) {
      const key = property?.id || property?.property || property?.key || property?.name
      if (key) keys.add(String(key))
    }
    for (const point of device.value?.telemetry ?? []) {
      if (point.key) keys.add(String(point.key))
    }
    for (const point of productTemplate.value?.dataPoints ?? []) {
      if (point.key) keys.add(String(point.key))
    }
    return [...keys]
  })

  // 订阅和展示共用同一有序列表，保留每组重点属性和补位的普通属性。
  const overviewRealtimePropertyKeys = computed(() => collectOverviewPropertyKeys(device.value?.thingModelMetadata))

  // 只有概览和属性页消费实时属性，接入、日志等页签不应建立属性订阅。
  const activeRealtimePropertyKeys = computed(() => (
    activeTab.value === 'overview'
      ? overviewRealtimePropertyKeys.value
      : activeTab.value === 'data' && dataInnerTab.value === 'property'
        ? propertyPageRealtimeKeys.value
      : []
  ))

  const activeRealtimePropertyKeySignature = computed(() => activeRealtimePropertyKeys.value.join(','))

  const overviewRealtimeProperties = computed(() => {
    const rows = new Map(realtimeProperties.value.map(item => [item.identifier, item]))
    return overviewRealtimePropertyKeys.value
      .map(key => rows.get(key))
      .filter((item): item is RealtimePropertyRow => !!item)
  })

  const realtimeEvents = computed<RealtimeEventRow[]>(() => {
    const events = device.value?.thingModelMetadata?.events ?? []
    return events.map((event: any): RealtimeEventRow => {
      const level = event.expands?.level || event.level
      const outputSource = event.outputs ?? event.output ?? event.valueType
      const outputs = Array.isArray(outputSource)
        ? outputSource
        : Array.isArray(outputSource?.properties)
          ? outputSource.properties
          : []
      return {
        id: event.id || event.name,
        name: event.name || event.id,
        level: level === 'critical' || level === 'urgent' ? 'critical' : level === 'major' || level === 'warn' ? 'major' : 'info',
        time: '-',
        description: event.description,
        valueType: event.valueType,
        outputs,
        expands: event.expands,
      }
    }).filter(item => Boolean(item.id))
  })

  const deviatingHealthPoints = computed(() =>
    (healthDiagnosis.value?.features.points ?? []).filter((point) => point.isDeviating),
  )

  const healthConnectionRules = computed<IotDeviceLibraryConnectionHealthRule[]>(() => {
    if (productTemplate.value) {
      return buildTemplateHealthConfigFromTemplate(productTemplate.value, {
        accessMode: device.value?.accessMode,
        risk: device.value?.risk,
      }).connectionRules
    }
    if (!device.value) return []
    const observation = healthDiagnosis.value?.timeline.observation ?? $t('IotDeviceDetail.health.noAdditionalDiagnosis')
    const lastSeen = device.value.lastSeen || '-'
    const status = device.value.status
    return ([{
      enabled: status === 'no-data',
      title: $t('IotDeviceMeta.business.noData'),
      condition: $t('IotDeviceDetail.health.noDataCondition', { lastSeen }),
      severity: 'watch',
      description: observation,
      suggestion: $t('IotDeviceDetail.health.noDataSuggestion'),
    }, {
      enabled: status === 'offline',
      title: $t('IotStandardModel.mapper.deviceOffline'),
      condition: $t('IotDeviceDetail.health.offlineCondition', { lastSeen }),
      severity: 'urgent',
      description: observation,
      suggestion: $t('IotDeviceDetail.health.offlineSuggestion'),
    }, {
      enabled: status === 'online' || status === 'alarm',
      title: $t('IotDeviceDetail.connectionHealth.anomaly.fluctuation'),
      condition: $t('IotDeviceDetail.health.fluctuationCondition', { lastSeen }),
      severity: device.value.risk === 'urgent' ? 'urgent' : 'watch',
      description: observation,
      suggestion: $t('IotDeviceDetail.health.fluctuationSuggestion'),
    }].filter((item) => item.enabled)) as IotDeviceLibraryConnectionHealthRule[]
  })

  const healthDeviationProperties = computed<IotDeviceLibraryThingModelProperty[]>(() => {
    if (productTemplate.value) {
      return buildTemplateHealthConfigFromTemplate(productTemplate.value, {
        accessMode: device.value?.accessMode,
        risk: device.value?.risk,
      }).deviationProperties
    }
    return deviatingHealthPoints.value.map((point) => ({
      id: point.pointKey,
      name: point.name,
      identifier: point.pointKey,
      dataType: 'number',
      accessMode: 'read',
      source: $t('IotStandardModel.common.deviceReport'),
      tags: [],
      description: point.normalRange?.hint || healthDiagnosis.value?.timeline.observation || '',
      expandedConfig: {
        displayName: point.name,
        valueType: 'number',
        reportStrategy: $t('IotDeviceDetail.runtime.source.deviceReport'),
        items: [
          { identifier: 'accessMode', name: $t('IotStandardModel.thingModel.meta.accessMode'), dataType: $t('IotDeviceDetail.commandCenter.access.read') },
          { identifier: 'unit', name: $t('IotSceneLinkage.editor.unit'), dataType: point.unit || '-' },
        ],
        thresholds: [],
        deviationConfig: {
          normalRange: formatHealthNormalRange(point),
          warningRange: point.status === 'warning' ? point.currentValue : '-',
          alarmRange: point.status === 'critical' ? point.currentValue : '-',
          description: point.normalRange?.hint || healthDiagnosis.value?.timeline.observation || '-',
          suggestion: $t('IotDeviceDetail.health.deviationSuggestion'),
        },
      },
    }))
  })

  // 无效数据与物模型阈值配置同属预处理能力，保持两处入口的可见条件一致。
  const canViewInvalidData = computed(() =>
    isNoCommunity && system.showThreshold,
  )

  const tabOptions = computed<Array<{ key: DeviceDetailTab; label: string; icon: string; count?: number }>>(() => [
    { key: 'overview', label: $t('IotDeviceDetail.detail.tab.overview'), icon: 'AppstoreOutlined' },
    { key: 'access', label: $t('IotDeviceDetail.detail.tab.access'), icon: 'WifiOutlined' },
    { key: 'thing-model', label: $t('IotDeviceDetail.detail.tab.thingModel'), icon: 'ApartmentOutlined' },
    { key: 'commands', label: $t('IotDeviceDetail.detail.tab.commands'), icon: 'CodeOutlined' },
    { key: 'data', label: $t('IotDeviceDetail.detail.tab.data'), icon: 'LineChartOutlined' },
    ...(processingSections.value.length ? [{ key: deviceProcessingEntry.key, label: $t(deviceProcessingEntry.labelKey), icon: deviceProcessingEntry.icon }] : []),
    { key: 'alarm', label: $t('DeviceAlarm.title.page'), icon: 'AlertOutlined' },
    { key: 'documents', label: $t('DeviceDocuments.tab'), icon: 'FolderOpenOutlined' },
    ...(canViewInvalidData.value ? [{ key: 'invalid' as const, label: $t('Detail.index.957187-29'), icon: 'FileTextOutlined' }] : []),
    { key: 'logs', label: $t('IotDeviceDetail.detail.tab.logs'), icon: 'FileTextOutlined' },
    ...extensionTabs.value.filter(tab => tab.key !== 'metrics').map(tab => ({ key: tab.key, label: tab.label(), icon: tab.icon })),
  ])

  function formatHealthNormalRange(point: NonNullable<IotDeviceHealthDiagnosis['features']>['points'][number]) {
    const range = point.normalRange
    if (!range) return '-'
    const min = range.min !== undefined ? `${range.min}` : ''
    const max = range.max !== undefined ? `${range.max}` : ''
    if (min && max) return `${min} ~ ${max}${point.unit ? ` ${point.unit}` : ''}`
    if (min) return `>= ${min}${point.unit ? ` ${point.unit}` : ''}`
    if (max) return `<= ${max}${point.unit ? ` ${point.unit}` : ''}`
    return '-'
  }

  function openRelatedRules(todo: IotDeviceTodo) {
    activeRuleTodo.value = todo
    ruleInfoOpen.value = true
  }

  function openTodoHandler(todo: IotDeviceTodo) {
    handlingTodo.value = todo
    todoHandlerOpen.value = true
  }

  // === 4. 实时快照与订阅 ===
  // 页签或可见属性变化重取快照，后发请求优先。推送另按订阅代次失效，避免同设备刷新误杀复用的回调。
  function clearRealtimeStatusSubscription() {
    statusSubscriptionGeneration++
    realtimeStatusSubscription.value?.unsubscribe?.()
    realtimeStatusSubscription.value = undefined
    realtimeStatusSubscriptionKey.value = ''
  }

  function clearRealtimePropertySubscription() {
    propertySubscriptionGeneration++
    realtimePropertySubscription.value?.unsubscribe?.()
    realtimePropertySubscription.value = undefined
    realtimePropertySubscriptionKey.value = ''
  }

  function clearRealtimeSubscriptions() {
    clearRealtimeStatusSubscription()
    clearRealtimePropertySubscription()
  }

  function normalizeRealtimePropertyValue(value: DevicePropertyValue): (DevicePropertyValue & { timeString: string }) | undefined {
    const rawProperty = String(value.property || value.id || value.key || '')
    if (!rawProperty) return undefined
    // 大小写不同的 ID 可以指向不同属性，历史上报仅在候选唯一时兼容大小写。
    const exact = realtimePropertyKeys.value.includes(rawProperty)
    const candidates = exact ? [] : realtimePropertyKeys.value.filter(key => key.toLowerCase() === rawProperty.toLowerCase())
    const property = candidates.length === 1 ? candidates[0] : rawProperty
    const nextValue = value.formatValue ?? value.value ?? '--'
    const nextTime = value.timeString || formatApiTime(value.timestamp, $t('IotDeviceDetail.detail.noReport'))
    return {
      ...value,
      property,
      formatValue: nextValue,
      timeString: nextTime,
    }
  }

  function mergeRealtimePropertyValue(value: DevicePropertyValue) {
    const normalized = normalizeRealtimePropertyValue(value)
    if (!normalized) return
    // 只合并本次实际收到的上报时间，乱序或无时间的快照不能推进最近上报事实。
    if (device.value && typeof normalized.timestamp === 'number' && Number.isFinite(normalized.timestamp)) {
      device.value = {
        ...device.value,
        lastReportAt: Math.max(device.value.lastReportAt ?? normalized.timestamp, normalized.timestamp),
      }
    }
    const property = normalized.property
    realtimePropertyValues.value = {
      ...realtimePropertyValues.value,
      [property]: normalized,
    }
    if (device.value?.telemetry?.length) {
      device.value = {
        ...device.value,
        telemetry: device.value.telemetry.map((point): IotTelemetryPoint => point.key === property
          ? {
              ...point,
              value: serializeRealtimePropertyValue(normalized.value),
              unit: undefined,
              updatedAt: normalized.timeString,
              status: 'normal',
            }
          : point),
      }
    }
  }

  function serializeRealtimePropertyValue(value: unknown): string {
    if (value === undefined || value === null) return '--'
    if (typeof value !== 'object') return String(value)
    try {
      return JSON.stringify(value)
    } catch {
      return '--'
    }
  }

  function handleRealtimePropertyValue(value: DevicePropertyValue) {
    mergeRealtimePropertyValue(value)
  }

  async function loadRealtimePropertySnapshot(properties = activeRealtimePropertyKeys.value, context = currentLoad()) {
    if (!realtimeActive.value) return
    // 嵌入配置面板只消费宿主的设备定义，实时数据由数据面板独立管理。
    if (props.embedded && props.embedded.panel !== 'data') return
    const current = device.value
    const productId = current?.productKey
    if (!isCurrentLoad(context) || current?.id !== context.deviceId || !productId || !properties.length) return
    const version = ++snapshotVersion

    const resp: any = await iotDeviceDetailRealApi.queryDashboard([
      {
        dashboard: 'device',
        object: productId,
        measurement: 'properties',
        dimension: 'history',
        params: {
          deviceId: current.id,
          history: 1,
          properties,
        },
      },
    ])
    if (!isCurrentLoad(context) || version !== snapshotVersion || device.value?.id !== current.id) return

    const values: Record<string, DevicePropertyValue> = {}
    for (const item of resp?.result ?? []) {
      const value = item?.data?.value || {}
      if (!value.property) continue
      values[value.property] = {
        timeString: item?.data?.timeString,
        timestamp: item?.data?.timestamp,
        ...value,
      }
    }
    realtimePropertyValues.value = {
      ...realtimePropertyValues.value,
      ...values,
    }
  }

  function mapStatePayloadToStatus(payload: any): IotDevice['status'] | undefined {
    const value = String(payload?.value?.type ?? payload?.value ?? payload?.state?.value ?? payload?.state ?? '').toLowerCase()
    if (value === 'online') return 'online'
    if (value === 'disabled' || value === 'notactive') return 'disabled'
    if (value === 'offline') return 'offline'
    return undefined
  }

  function startRealtimeSubscriptions(context = currentLoad()) {
    if (!realtimeActive.value) return
    if (props.embedded && props.embedded.panel !== 'data') {
      clearRealtimeSubscriptions()
      return
    }
    const current = device.value
    const properties = detailContent.value ? [] : activeRealtimePropertyKeys.value
    if (!isCurrentLoad(context) || current?.id !== context.deviceId) return
    const productId = current.productKey || ''
    // 同一设备刷新无需重建订阅；回调只检查设备身份，避免被刷新版本永久失效。
    const isCurrentDevice = () => !disposed && realtimeActive.value && device.value?.id === current.id
      && deviceId.value === current.id && projectId.value === context.projectId

    const statusSubscriptionKey = current.id
    if (realtimeStatusSubscriptionKey.value !== statusSubscriptionKey) {
      clearRealtimeStatusSubscription()
      realtimeStatusSubscriptionKey.value = statusSubscriptionKey
      const generation = statusSubscriptionGeneration
      realtimeStatusSubscription.value = subscribeDeviceStatus(current.id, (payload) => {
        if (generation !== statusSubscriptionGeneration || !isCurrentDevice()) return
        const status = mapStatePayloadToStatus(payload)
        if (status && device.value) {
          device.value = {
            ...device.value,
            status,
            connectionStatus: status === 'disabled' ? 'disabled' : status === 'online' ? 'online' : 'offline',
            lastSeen: formatApiTime(payload?.timestamp, device.value.lastSeen),
            ...(typeof payload?.timestamp === 'number' && Number.isFinite(payload.timestamp) ? {
              lastSeenTimestamp: payload.timestamp,
              ...(status === 'online' ? { onlineAt: payload.timestamp } : status === 'offline' ? { offlineAt: payload.timestamp } : {}),
            } : {}),
          }
        }
      })
    }

    const propertySubscriptionKey = `${current.id}:${productId}:${properties.join(',')}`
    if (realtimePropertySubscriptionKey.value === propertySubscriptionKey) return

    clearRealtimePropertySubscription()
    realtimePropertySubscriptionKey.value = propertySubscriptionKey

    if (properties.length) {
      const generation = propertySubscriptionGeneration
      realtimePropertySubscription.value = subscribeDeviceProperties(current.id, productId, properties, value => {
        if (generation === propertySubscriptionGeneration && isCurrentDevice()) handleRealtimePropertyValue(value)
      })
    }
  }

  // === 5. 主加载与旧 Metadata Store 兼容 ===
  // 接受当前身份的设备后才同步旧 Store，嵌入定义与路由不匹配时禁止沿用上一台设备。
  async function loadDevice(context = beginLoad()) {
    if (!isCurrentLoad(context)) return
    if (!context.deviceId) {
      device.value = null
      syncLegacyMetadataDevice(null)
      return
    }
    // Tab 重建时仅映射入口数据；独立详情仍由自身加载，并保留请求版本保护。
    const result = props.embedded ? null : await iotDeviceService.getDevice(context.projectId, context.deviceId)
    if (!isCurrentLoad(context)) return
    device.value = props.embedded
      ? (props.embedded.deviceDetail?.id === context.deviceId ? mapApiDevice(props.embedded.deviceDetail, context.projectId) : null)
      : (result?.ok ? result.data : null)
    acceptedLoadIdentity = `${context.projectId}:${context.deviceId}`
    syncLegacyMetadataDevice(device.value)
    realtimePropertyValues.value = {}
    propertyPageRealtimeKeys.value = []
    if (!detailContent.value) await loadRealtimePropertySnapshot(undefined, context)
    startRealtimeSubscriptions(context)
  }

  /**
   * 原版 Metadata 组件以实例 store 作为数据源；SaaS 详情切换设备时必须同步有效物模型，
   * 它还通过 features 限制物模型操作，因此不可只同步 metadata。
   * 否则会把上一台设备的 metadata 读取或保存到当前标签。
   */
  function syncLegacyMetadataDevice(current: IotDevice | null) {
    if (!current) {
      // Suspense 会先加载新详情再卸载旧详情；旧页面只能释放自己最后写入的状态。
      if (syncedMetadataCurrent && instanceStore.current === syncedMetadataCurrent) {
        instanceStore.setCurrent({} as DeviceInstance)
      }
      syncedMetadataCurrent = undefined
      return
    }
    const metadata = JSON.stringify(current.thingModelMetadata ?? {
      properties: [],
      functions: [],
      events: [],
      tags: [],
    })
    const productMetadata = JSON.stringify(current.productThingModelMetadata ?? current.thingModelMetadata ?? {
      properties: [],
      functions: [],
      events: [],
      tags: [],
    })
    instanceStore.setCurrent({
      id: current.id,
      name: current.name,
      describe: current.summary,
      description: current.summary,
      productId: current.productId || current.productKey || '',
      productName: current.productName,
      parentId: current.parentId,
      features: current.features ?? [],
      // 映射页从实例 store 查询协议物模型，必须同步协议与传输类型才能加载目标属性。
      protocol: current.protocol,
      transport: current.transport,
      accessProvider: current.accessProvider,
      accessId: current.accessId,
      metadata,
      productMetadata,
      independentMetadata: Boolean(current.independentMetadata),
      state: { value: current.status, text: current.status },
      deviceType: { value: current.deviceTypeValue || current.deviceType, text: current.deviceType },
      configuration: current.configuration || {},
      tags: current.tags,
    } as DeviceInstance)
    // 保存 store 中实际的响应式对象，同一设备的两个面板也必须区分归属。
    syncedMetadataCurrent = instanceStore.current
  }

  async function loadCommands(context = currentLoad()) {
    if (!isCurrentLoad(context)) return
    const result = await iotDeviceService.listDeviceCommands(context.projectId, context.deviceId)
    if (!isCurrentLoad(context)) return
    deviceCommands.value = result.ok ? result.data : []
  }

  let workbenchVersion = 0
  async function loadWorkbench(context = currentLoad()) {
    if (!isCurrentLoad(context)) return
    // 不同待办可交错完成，较早的工作台快照不能覆盖后一次刷新。
    const version = ++workbenchVersion
    const result = await iotDeviceService.getWorkbench({
      projectId: context.projectId,
      keyword: '',
      connectionStatus: 'all',
      businessStatus: 'all',
      risk: 'all',
      area: 'all',
      productName: 'all',
      owner: 'all',
    })
    if (!isCurrentLoad(context) || version !== workbenchVersion) return
    workbench.value = result.ok ? result.data : null
  }

  async function loadChildDevices(context = currentLoad()) {
    if (!isCurrentLoad(context)) return
    if (!device.value?.id || !isGatewayDevice.value) {
      childDeviceCount.value = 0
      return
    }
    const resp = await iotDeviceDetailRealApi.queryChildDevices({
      pageIndex: 0,
      pageSize: 100,
      terms: [{ column: 'parentId', value: device.value.id, termType: 'eq' }],
    })
    if (!isCurrentLoad(context)) return
    // 子设备接口兼容平铺总数、分页总数与无分页列表，显式 0 不回退到当前页行数。
    const result = resp?.result as { total?: unknown; page?: { total?: unknown } } | undefined
    childDeviceCount.value = Number(result?.total ?? result?.page?.total ?? extractRows(result).length)
  }

  async function runDiagnosis(context = currentLoad()) {
    if (!isCurrentLoad(context)) return
    const result = await iotDeviceService.getDeviceHealthDiagnosis(context.projectId, context.deviceId)
    if (!isCurrentLoad(context)) return
    healthDiagnosis.value = result.ok ? result.data : null
  }

  // === 6. 待办与命令动作锁 ===
  // 两种待办动作共用同一条目的锁，抽屉关闭后仍允许处理其他条目。命令面板只有一个执行结果槽。
  const pendingTodos = new Map<string, number>()
  let todoVersion = 0
  let commandExecutionVersion = 0

  function invalidateActions() {
    pendingTodos.clear()
    todoBusyId.value = ''
    commandExecutionVersion++
    commandBusy.value = false
  }

  async function submitTodo(method: 'completeTodo' | 'snoozeTodo', todoId: string, action?: string) {
    const context = currentLoad()
    if (!isCurrentLoad(context) || !context.deviceId || pendingTodos.has(todoId)) return
    const version = ++todoVersion
    pendingTodos.set(todoId, version)
    todoBusyId.value = todoId
    try {
      await iotDeviceService[method](context.projectId, todoId, action)
      if (pendingTodos.get(todoId) === version && isCurrentLoad(context)) await loadWorkbench(context)
    } finally {
      if (pendingTodos.get(todoId) === version) {
        pendingTodos.delete(todoId)
        if (todoBusyId.value === todoId) todoBusyId.value = [...pendingTodos.keys()].pop() ?? ''
      }
    }
  }

  function onCompleteTodo(todoId: string, action?: string) {
    return submitTodo('completeTodo', todoId, action)
  }

  function onSnoozeTodo(todoId: string, action?: string) {
    return submitTodo('snoozeTodo', todoId, action)
  }

  async function onExecuteDeviceCommand(commandId: string, params: Record<string, unknown>) {
    const context = currentLoad()
    if (!isCurrentLoad(context) || !context.deviceId || commandBusy.value) return
    const version = ++commandExecutionVersion
    commandBusy.value = true
    try {
      const result = await iotDeviceService.executeDeviceCommand({
        projectId: context.projectId,
        deviceId: context.deviceId,
        commandId,
        params,
      })
      if (version === commandExecutionVersion && isCurrentLoad(context) && result.ok) {
        commandExecution.value = result.data
      }
    } finally {
      if (version === commandExecutionVersion) commandBusy.value = false
    }
  }

  function setPropertyPageRealtimeKeys(keys: string[]) {
    propertyPageRealtimeKeys.value = keys
  }

  async function loadAll() {
    if (disposed) return
    const context = beginLoad()
    await loadDevice(context)
    // 自定义内容拥有自己的数据与诊断生命周期；头部只保留设备信息和在线状态。
    if (!isCurrentLoad(context) || !context.deviceId) return
    if (props.embedded) return
    if (detailContent.value) {
      await detailContentRef.value?.refresh?.()
      return
    }
    await loadCommands(context)
    if (!isCurrentLoad(context)) return
    await loadWorkbench(context)
    if (!isCurrentLoad(context)) return
    await loadChildDevices(context)
    if (!isCurrentLoad(context)) return
    await runDiagnosis(context)
  }

  /** 子内容显式写入后只更新头部，避免再次触发子内容刷新形成循环。 */
  async function onDetailContentChanged(changedDeviceId: string) {
    if (disposed || changedDeviceId !== deviceId.value) return
    await loadDevice()
  }

  useIotDataAccessRefresh(projectId, async () => {
    await loadAll()
  })

  onMounted(() => {
    updateTagsOverflow()
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', updateTagsOverflow)
    }
  })

  // === 7. KeepAlive 与卸载释放 ===
  // KeepAlive 停用会保留 effect scope，必须显式暂停实时资源，首次激活不重复首查。
  onDeactivated(() => {
    realtimeActive.value = false
    snapshotVersion++
    clearRealtimeSubscriptions()
  })
  onActivated(() => {
    if (!realtimeActive.value) {
      realtimeActive.value = true
      if (acceptedLoadIdentity !== `${projectId.value}:${deviceId.value}`) void loadAll()
      else startRealtimeSubscriptions()
    }
  })

  onScopeDispose(() => {
    disposed = true
    invalidateActions()
    loadVersion += 1
    snapshotVersion += 1
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', updateTagsOverflow)
    }
    clearRealtimeSubscriptions()
    syncLegacyMetadataDevice(null)
    EventEmitter.unSubscribe(['MetadataChanged'], onMetadataChanged)
  })

  function onMetadataChanged(payload?: { type?: string; id?: string }) {
    if (payload?.type !== 'device' || payload.id !== device.value?.id) return
    if (props.embedded) onEmbeddedMetadataChanged?.()
    else void loadAll()
  }

  EventEmitter.subscribe(['MetadataChanged'], onMetadataChanged)

  // 宿主保存后传回新定义，更新当前面板，避免各 Tab 自行重复刷新。
  watch(() => props.embedded?.deviceDetail, () => {
    if (props.embedded) void loadDevice()
  })

  watch([projectId, deviceId], async ([nextProjectId, nextDeviceId], [previousProjectId, previousDeviceId]) => {
    if (nextProjectId === previousProjectId && nextDeviceId === previousDeviceId) return
    commandExecution.value = null
    if (!realtimeActive.value) return
    clearRealtimeSubscriptions()
    tagEditorOpen.value = false
    await loadAll()
    if (!disposed && nextProjectId === projectId.value && nextDeviceId === deviceId.value) {
      await nextTick(updateTagsOverflow)
    }
  })

  watch(
    thingModelTags,
    () => {
      updateTagsOverflow()
    },
    { deep: true, immediate: true },
  )

  watch([activeRealtimePropertyKeySignature, () => props.embedded?.panel], async () => {
    if (disposed || initializing.value || !device.value?.id || detailContent.value) return
    const context = currentLoad()
    await loadRealtimePropertySnapshot(undefined, context)
    startRealtimeSubscriptions(context)
  })

  return {
    ready: loadAll().finally(() => { if (!disposed) initializing.value = false }),
    $t,
    projectId,
    device,
    deviceUpdatePermission,
    detailContent,
    detailContentRef,
    onDetailContentChanged,
    workbench,
    deviceCommands,
    commandExecution,
    commandBusy,
    todoHandlerOpen,
    handlingTodo,
    todoBusyId,
    ruleInfoOpen,
    activeRuleTodo,
    savingTags,
    tagEditorOpen,
    tagsListRef,
    tagsExpanded,
    tagsOverflow,
    actionBusyId,
    actionKind,
    canOpenProductDetail,
    activeTab,
    setActiveTab,
    primaryActiveTab,
    setPrimaryTab,
    processingSections,
    openEditDrawer,
    ...parentDeviceLink,
    openProductDetail,
    backToDeviceList,
    toggleDeviceEnabled,
    copyDeviceId,
    confirmDeleteDevice,
    deviceNameText,
    deviceSnText,
    productNameText,
    deviceTypeText,
    isDeviceDisabled,
    productTemplate,
    thingModelTags,
    formatTagTooltipValueOnly,
    toggleTagsExpanded,
    saveTags,
    canRemoveTag,
    removeTag,
    thingModelDefinition,
    deviceTodos,
    activeRuleRows,
    ruleInfoTitle,
    ruleInfoSub,
    realtimeProperties,
    overviewRealtimeProperties,
    realtimeEvents,
    healthConnectionRules,
    healthDeviationProperties,
    tabOptions,
    openRelatedRules,
    openTodoHandler,
    mergeRealtimePropertyValue,
    onCompleteTodo,
    onSnoozeTodo,
    onExecuteDeviceCommand,
    setPropertyPageRealtimeKeys,
    activeExtension,
    canDeviceAction,
    canInlineEditDeviceMetadata,
  }
}

export type IotDeviceDetailViewState = UnwrapRef<ReturnType<typeof useIotDeviceDetailView>>
