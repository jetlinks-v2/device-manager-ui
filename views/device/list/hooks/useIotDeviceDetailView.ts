import { computed, nextTick, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore, useMenuStore, useSystemStore } from '@jetlinks-web-core/store'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import { EventEmitter, onlyMessage } from '@jetlinks-web/utils'
import useClipboard from 'vue-clipboard3'
import { findStoredTag, mergeTagDefinitions, formatTagValue as getFormattedTagValue, type DeviceTag } from '../components/device-detail/tags/tagEditor'
import {
  deleteDevice_api,
  deployDevice_api,
  undeployDevice_api,
} from '@device-manager-ui/api/device'
import { DEVICE_CATEGORY_META } from './useDeviceLibraryMeta'
import { getObjectTypeIcon } from '@jetlinks-web-core/components/IconValue/objectTypeIcons'
import { useDeviceLibrary } from './useDeviceLibrary'
import { useIotDataAccessRefresh } from './useIotDataAccessRefresh'
import { buildIotDeviceHealthPath, buildIotDeviceListPath, resolveIotProjectId } from './useIotDeviceRouting'
import { getIotDeviceConnectionStatus } from './useIotDeviceStatus'
import type { DeviceCategory, DeviceTemplate } from '../services/device-library/types'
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
  RealtimeEventLevel,
  RealtimeEventRow,
  RealtimePropertyRow,
  RealtimeServiceRow,
  SimulatorActionMode,
  SimulatorDirection,
  SimulatorLog,
  SimulatorPreset,
  SimulatorSession,
  SimulatorStatus,
  SimulatorTrace,
  SimulatorTraceStep,
} from '../components/device-detail/iotDeviceDetail.types'
import {
  buildThingModelDefinitionFromMetadata,
  buildTemplateHealthConfigFromTemplate,
  buildThingModelDefinitionFromTemplate,
} from '@device-manager-ui/views/device/shared/standard-model/standardModelMappers'
import { useDeviceDetailTabs } from './useDeviceDetailTabs'
import { useDeviceDetailPermissions } from './useDeviceDetailPermissions'
import { useDeviceListProvider } from './useDeviceListProvider'
import { useIotDeviceParentLink } from './useIotDeviceParentLink'
import type { OverviewAccessSummary } from './useIotDeviceOverview'
import { normalizeDeviceDetailTab, type DeviceDetailTab } from './deviceDetailTabs'
import { deviceProcessingEntry, deviceProcessingEntryKey, getDeviceProcessingSections, resolveDeviceProcessingEntry } from '../../components/deviceProcessingTabs'
import type { UnwrapRef } from 'vue'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import type { DeviceInstance } from '@device-manager-ui/views/device/Instance/typings'
import { collectOverviewPropertyKeys, isKeyMetricProperty, selectOverviewProperties } from '@device-manager-ui/utils/deviceThingModel'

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

/** 编排设备详情的加载、订阅、路由和用户操作；展示区块只消费状态与动作。 */
export function useIotDeviceDetailView(props: IotDeviceDetailViewProps = {}, onEmbeddedMetadataChanged?: () => void) {
  type DataInnerTab = 'property' | 'event' | 'function' | 'trace'
  type RecordsInnerTab = 'alarm' | 'log' | 'threshold'
  type AdvancedInnerTab = 'connection' | 'thing-model' | 'parsing' | 'children' | 'health' | 'threshold'
  type ThingModelKind = 'properties' | 'events' | 'functions' | 'tags'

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
  const healthPath = computed(() => buildIotDeviceHealthPath(projectId.value, deviceId.value, undefined, route))
  let disposed = false
  let loadVersion = 0
  let snapshotVersion = 0
  const currentLoad = () => ({ version: loadVersion, projectId: projectId.value, deviceId: deviceId.value })
  type DetailLoad = ReturnType<typeof currentLoad>
  const isCurrentLoad = (context: DetailLoad) => !disposed && context.version === loadVersion
    && context.projectId === projectId.value && context.deviceId === deviceId.value
    && (Boolean(props.embedded) || context.deviceId === standaloneDeviceId)
  const beginLoad = () => { loadVersion += 1; return currentLoad() }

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
  const hasTransparentCodec = computed(() =>
    Boolean(device.value?.features?.some((item: any) => item?.id === 'transparentCodec')),
  )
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
  const tagsExpandedOffset = ref(0)
  const actionBusyId = ref('')
  const actionKind = ref<'toggle' | 'delete' | ''>('')
  const actionError = ref('')

  const realtimeKeyword = ref('')
  const realtimeAccessFilter = ref<'all' | RealtimeAccessMode>('all')
  const realtimePropertyValues = ref<Record<string, DevicePropertyValue>>({})
  const realtimeStatusSubscription = ref<any>()
  const realtimePropertySubscription = ref<any>()
  const realtimeStatusSubscriptionKey = ref('')
  const realtimePropertySubscriptionKey = ref('')
  const liveSimulatorTraces = ref<SimulatorTrace[]>([])
  const childDeviceCount = ref(0)
  const propertyPageRealtimeKeys = ref<string[]>([])

  const DATA_TAB_KEYS: DataInnerTab[] = ['property', 'event', 'function', 'trace']
  const RECORDS_TAB_KEYS: RecordsInnerTab[] = ['alarm', 'log', 'threshold']
  const ADVANCED_TAB_KEYS: AdvancedInnerTab[] = ['connection', 'thing-model', 'parsing', 'children', 'health', 'threshold']
  const THING_MODEL_KIND_KEYS: ThingModelKind[] = ['properties', 'events', 'functions', 'tags']

  function normalizeDataInnerTab(value: unknown): DataInnerTab {
    return typeof value === 'string' && DATA_TAB_KEYS.includes(value as DataInnerTab) ? value as DataInnerTab : 'property'
  }

  function normalizeRecordsInnerTab(value: unknown): RecordsInnerTab {
    return typeof value === 'string' && RECORDS_TAB_KEYS.includes(value as RecordsInnerTab) ? value as RecordsInnerTab : 'alarm'
  }

  function normalizeAdvancedInnerTab(value: unknown): AdvancedInnerTab {
    if (value === 'function') return 'connection'
    if (value === 'deviation') return 'health'
    return typeof value === 'string' && ADVANCED_TAB_KEYS.includes(value as AdvancedInnerTab) ? value as AdvancedInnerTab : 'connection'
  }

  function normalizeThingModelKind(value: unknown): ThingModelKind {
    return typeof value === 'string' && THING_MODEL_KIND_KEYS.includes(value as ThingModelKind)
      ? value as ThingModelKind
      : 'properties'
  }

  const dataInnerTab = computed<DataInnerTab>(() => {
    if (props.embedded) return 'property'
    if (activeTab.value !== 'data') return 'property'
    if (route.query.tab === 'commands' || route.query.tab === 'function') return 'function'
    return normalizeDataInnerTab(route.query.sub)
  })
  const recordsInnerTab = computed<RecordsInnerTab>(() => route.query.tab === 'records' ? normalizeRecordsInnerTab(route.query.sub) : 'alarm')
  const advancedInnerTab = computed<AdvancedInnerTab>(() => {
    if (route.query.tab !== 'advanced' && activeTab.value !== 'access') return 'connection'
    const tab = normalizeAdvancedInnerTab(route.query.sub)
    if (tab === 'parsing' && !hasTransparentCodec.value) return 'connection'
    if (tab === 'children' && !isGatewayDevice.value) return 'connection'
    return tab
  })

  const thingModelKind = computed<ThingModelKind>(() => normalizeThingModelKind(route.query.thingModelKind))

  const simulatorPaused = ref(false)
  const simulatorActiveMode = ref<SimulatorActionMode>('property-report')
  const simulatorTarget = ref('')
  const simulatorPayload = ref('')
  const simulatorDrawerOpen = ref(false)
  const simulatorSelectedTraceId = ref('')
  const accessDetailRef = ref<{
    refresh?: () => Promise<void>
    accessDetail?: { configuration?: Record<string, unknown> }
    addressRows?: Array<{ address: string; health?: number }>
    configGroups?: Array<{ name: string; properties: AccessConfigProperty[] }>
    principalRows?: OverviewAccessSummary['principalRows']
    connectionRows?: Array<{ label: string; value: string }>
  } | null>(null)

  type AccessConfigProperty = {
    property: string
    name: string
    type?: {
      type?: string
      elements?: Array<{ text: string; value: unknown }>
      trueText?: string
      trueValue?: unknown
      falseText?: string
      falseValue?: unknown
    }
    value?: string
  }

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

    if (tab === 'access') {
      nextQuery.sub = 'connection'
    } else if (tab === 'commands') {
      delete nextQuery.sub
    } else if (tab === 'data') {
      delete nextQuery.sub
    } else if (tab === 'alarm') {
      delete nextQuery.sub
    } else if (tab === 'logs') {
      delete nextQuery.sub
    } else {
      delete nextQuery.sub
    }

    router.replace({
      query: nextQuery,
    })
  }

  function setInnerTab(tab: 'data' | 'records' | 'advanced', sub: string): void {
    const tabMap: Record<string, DeviceDetailTab> = {
      data: sub === 'function' ? 'commands' : 'data',
      records: 'logs',
      advanced: 'access',
    }
    router.replace({
      query: {
        ...route.query,
        tab: tabMap[tab],
        ...(tabMap[tab] === 'access' ? { sub: 'connection' } : {}),
      },
    })
  }

  function openThingModelTab() {
    router.replace({
      query: {
        ...route.query,
        tab: 'thing-model',
      },
    })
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

  function displayRealText(value?: string | null, placeholders: string[] = []) {
    const text = displayText(value)
    return text !== '--' && !placeholders.includes(text) ? text : '--'
  }

  function uniqueDisplayTexts(values: Array<string | undefined | null>) {
    return [...new Set(values
      .map((value) => String(value ?? '').trim())
      .filter((value) => value && !['--', '未分组', '未设置位置'].includes(value)))]
  }

  function limitedDisplayText(values: string[]) {
    if (!values.length) return $t('comm.table.empty')
    const visible = values.slice(0, 2).join($t('IotDeviceList.presentation.separator'))
    return values.length > 2 ? $t('IotDeviceDetail.detail.moreItems', { value: visible, count: values.length }) : visible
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
  const regionItems = computed(() => uniqueDisplayTexts([
    ...(device.value?.areaBindings ?? []).map((item) => item.area),
    device.value?.area,
  ]))
  const regionText = computed(() => limitedDisplayText(regionItems.value))
  const regionFullText = computed(() => regionItems.value.join($t('IotDeviceList.presentation.separator')) || regionText.value)
  const deviceAddressText = computed(() => displayRealText((device.value as any)?.address || device.value?.location, ['未设置位置']))
  const businessGroupItems = computed(() => uniqueDisplayTexts([
    ...(device.value?.groupBindings ?? []).map((item) => item.name),
    device.value?.groupName,
  ]))
  const businessGroupText = computed(() => limitedDisplayText(businessGroupItems.value))
  const businessGroupFullText = computed(() => businessGroupItems.value.join($t('IotDeviceList.presentation.separator')) || businessGroupText.value)
  const lastSeenText = computed(() => {
    const text = device.value?.lastSeen?.trim()
    return text && text !== '--' ? text : $t('IotDeviceDetail.detail.notReported')
  })
  const isDeviceDisabled = computed(() => device.value ? getIotDeviceConnectionStatus(device.value) === 'disabled' : false)
  // 启用状态或其他操作执行中时，删除入口和确认弹层必须同时禁用。
  const deleteActionDisabled = computed(() => Boolean(actionBusyId.value && actionKind.value !== 'delete') || !isDeviceDisabled.value)

  const productTemplate = computed(() => {
    if (!device.value?.productKey) return null
    // 优先按产品标识匹配，旧设备信息再按产品名称兼容查找。
    return (deviceLibrary.devices.value.find(item => item.id === device.value?.productKey)
      ?? deviceLibrary.devices.value.find(item => item.name === device.value?.productName)
      ?? null) as DeviceTemplate | null
  })

  const isGatewayDevice = computed(() => device.value?.deviceTypeValue === 'gateway')

  const thingModelTags = computed<Record<string, any>[]>(() => {
    const definitions = device.value?.thingModelMetadata?.tags || []
    const values = device.value?.thingModelTags || []
    return mergeTagDefinitions(definitions, values)
  })

  function getTagKey(item: Record<string, any>) {
    return String(item.key || item.id || item.name || '')
  }

  function getTagLabel(item: Record<string, any>) {
    return String(item.name || item.key || item.id || '')
  }

  function formatTagValue(item: Record<string, any>) {
    return getFormattedTagValue(item)
  }

  function isTagValueEmpty(item: Record<string, any>) {
    const value = formatTagValue(item)
    if (value === undefined || value === null) return true
    if (typeof value === 'string' && value.trim() === '') return true
    return false
  }

  function formatTagLine(item: Record<string, any>) {
    const label = getTagLabel(item)
    if (isTagValueEmpty(item)) return $t('IotDeviceDetail.detail.tagUnsetLine', { label })
    const value = formatTagValue(item)
    return $t('IotDeviceDetail.detail.tagValueLine', { label, value: value !== null && typeof value === 'object' ? JSON.stringify(value) : value })
  }

  function formatTagTooltipValueOnly(item: Record<string, any>) {
    if (isTagValueEmpty(item)) return $t('IotDeviceDetail.detail.unset')
    const value = formatTagValue(item)
    if (value !== null && typeof value === 'object') return JSON.stringify(value)
    return String(value)
  }

  function updateTagsOverflow() {
    void nextTick(() => {
      const el = tagsListRef.value
      if (!el) {
        tagsOverflow.value = false
        tagsExpandedOffset.value = 0
        return
      }
      tagsExpandedOffset.value = Math.max(el.scrollHeight - 26, 0)
      tagsOverflow.value = tagsExpandedOffset.value > 0
      if (!tagsOverflow.value) tagsExpanded.value = false
    })
  }

  function toggleTagsExpanded() {
    tagsExpanded.value = !tagsExpanded.value
    void nextTick(updateTagsOverflow)
  }

  function isEmptyTagValue(value: unknown) {
    return value === undefined || value === null || (typeof value === 'string' && value.trim() === '')
  }

  async function saveTags(tags: Record<string, any>[]): Promise<boolean> {
    if (!device.value?.id || savingTags.value || !canDeviceAction('update')) return false
    const savedDeviceId = device.value.id
    const savedProjectId = projectId.value
    savingTags.value = true
    try {
      const tagsToSave = tags.filter((tag) => getTagKey(tag) && !isEmptyTagValue(tag.value))
      const tagsToDelete = tags.filter((tag) => getTagKey(tag) && isEmptyTagValue(tag.value))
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

  const showDataThingModelAction = computed(() => (
    activeTab.value === 'data'
    && (dataInnerTab.value === 'property' || dataInnerTab.value === 'event' || dataInnerTab.value === 'function')
  ))

  const overviewConnectionSnapshot = computed(() => {
    const principalFields = accessDetailRef.value?.principalRows?.[0]?.fields ?? []
    const connectionRows = accessDetailRef.value?.connectionRows ?? []
    const identifier = principalFields.find((item) => item.label === $t('IotDeviceDetail.connection.field.identifier'))?.value || device.value?.identifier || '-'
    const tokenField = principalFields.find((item) => item.label === 'Token' || item.label === $t('IotDeviceDetail.accessDetail.username'))
    const connectionAddress = connectionRows.find((item) => item.label === $t('IotDeviceDetail.connection.field.address'))?.value || '-'
    const protocol = connectionRows.find((item) => item.label === $t('IotHealthPage.detail.field.protocol'))?.value || device.value?.accessMode || '-'
    const transport = connectionRows.find((item) => item.label === $t('IotDeviceDetail.accessDetail.transport'))?.value || '-'
    const recentCommunication = connectionRows.find((item) => item.label === $t('IotDeviceDetail.connection.field.lastCommunication'))?.value || device.value?.lastSeen || '-'

    return [
      { label: $t('IotHealthPage.detail.field.id'), value: device.value?.identifier || device.value?.id || '-' },
      { label: $t('IotDeviceDetail.connection.field.address'), value: connectionAddress },
      { label: $t('IotHealthPage.detail.field.protocol'), value: protocol },
      { label: $t('IotDeviceDetail.accessDetail.transport'), value: transport },
      { label: $t('IotDeviceDetail.detail.authIdentifier'), value: identifier },
      { label: $t('IotDeviceDetail.connection.field.lastCommunication'), value: recentCommunication },
      ...(tokenField ? [{ label: tokenField.label, value: tokenField.value }] : []),
    ]
  })

  const overviewAccessSummary = computed<OverviewAccessSummary>(() => ({
    addressRows: accessDetailRef.value?.addressRows ?? [],
    configGroups: (accessDetailRef.value?.configGroups ?? []).map((group) => ({
      ...group,
      properties: group.properties.map((item) => ({
        ...item,
        value: formatAccessConfigValue(item, accessDetailRef.value?.accessDetail?.configuration?.[item.property]),
      })),
    })),
    principalRows: accessDetailRef.value?.principalRows ?? [],
  }))

  const categoryKey = computed<DeviceCategory | null>(() => productTemplate.value?.category ?? null)

  const categoryIcon = computed<string>(() => {
    if (categoryKey.value) return DEVICE_CATEGORY_META[categoryKey.value].icon
    return getObjectTypeIcon('device')
  })

  function isNumericPoint(point: IotTelemetryPoint): boolean {
    if (!point.unit) return false
    return !Number.isNaN(Number(point.value))
  }

  const deviceTodos = computed(() => {
    const todos = workbench.value?.todos ?? []
    return todos.filter((todo) => todo.deviceIds.includes(deviceId.value))
  })

  const relatedActionTodos = computed(() => {
    return deviceTodos.value.filter((todo) => todo.actionKind === 'verify-alarm' || todo.actionKind === 'adjust-rule')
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

  const overviewRealtimePropertyKeys = computed(() => {
    return collectOverviewPropertyKeys(device.value?.thingModelMetadata)
  })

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
    const rows = new Map(realtimeProperties.value.map(item => [item.identifier.toLowerCase(), item]))
    return selectOverviewProperties(device.value?.thingModelMetadata)
      .map(({ property }) => property.id || property.property || property.key || property.name)
      .filter(Boolean)
      .map(key => rows.get(String(key).toLowerCase()))
      .filter((item): item is RealtimePropertyRow => !!item)
  })

  const filteredRealtimeProperties = computed(() => {
    const value = realtimeKeyword.value.trim().toLowerCase()
    return realtimeProperties.value.filter((item) => {
      const matchesAccess = realtimeAccessFilter.value === 'all' || item.accessMode === realtimeAccessFilter.value
      const matchesKeyword = !value || [
        item.name,
        item.identifier,
        item.groupName,
        item.description,
      ].join(' ').toLowerCase().includes(value)
      return matchesAccess && matchesKeyword
    })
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

  const realtimeServices = computed<RealtimeServiceRow[]>(() => {
    if (!device.value) return []
    const enabled = device.value.status !== 'offline' && device.value.status !== 'no-data' && device.value.status !== 'disabled'
    return [
      {
        id: 'read-properties',
        name: $t('IotDeviceDetail.trace.messageType.readProperty'),
        identifier: 'readProperties',
        callMode: 'sync',
        inputCount: 1,
        outputCount: device.value.telemetry.length,
        status: enabled ? 'enabled' : 'disabled',
      },
      {
        id: 'sync-config',
        name: $t('IotDeviceDetail.simulator.syncConfig'),
        identifier: 'syncConfig',
        callMode: 'sync',
        inputCount: device.value.rules.length,
        outputCount: 1,
        status: enabled && device.value.rules.length > 0 ? 'enabled' : 'disabled',
      },
      {
        id: 'run-diagnosis',
        name: $t('IotDeviceDetail.simulator.runDiagnosis'),
        identifier: 'runDiagnosis',
        callMode: 'async',
        inputCount: 1,
        outputCount: 4,
        status: 'enabled',
      },
    ]
  })

  const simulatorPresets = computed<SimulatorPreset[]>(() => {
    const propertyOptions = realtimeProperties.value.map((item) => ({ key: item.identifier, label: item.name }))
    const eventOptions = realtimeEvents.value.length
      ? realtimeEvents.value.map((item) => ({ key: item.id, label: item.name }))
      : [{ key: 'status-report', label: $t('IotDeviceDetail.simulator.statusReport') }]
    const serviceOptions = realtimeServices.value.map((item) => ({ key: item.identifier, label: item.name }))
    const defaultProperty = propertyOptions[0]?.key ?? 'status'
    const defaultEvent = eventOptions[0]?.key ?? 'status-report'
    const defaultService = serviceOptions[0]?.key ?? 'readProperties'

    return [
      {
        mode: 'property-report',
        label: $t('IotDeviceDetail.connection.log.propertyReport'),
        description: $t('IotDeviceDetail.simulator.propertyReportDescription'),
        payload: buildSimulatorPayload('property-report', defaultProperty),
        targetOptions: propertyOptions.length ? propertyOptions : [{ key: 'status', label: $t('IotDeviceGroups.field.status') }],
        defaultTarget: defaultProperty,
      },
      {
        mode: 'event-report',
        label: $t('IotSceneLinkage.operator.reportEvent'),
        description: $t('IotDeviceDetail.simulator.eventReportDescription'),
        payload: buildSimulatorPayload('event-report', defaultEvent),
        targetOptions: eventOptions,
        defaultTarget: defaultEvent,
      },
      {
        mode: 'service-call',
        label: $t('IotDeviceDetail.simulator.serviceCall'),
        description: $t('IotDeviceDetail.simulator.serviceCallDescription'),
        payload: buildSimulatorPayload('service-call', defaultService),
        targetOptions: serviceOptions.length ? serviceOptions : [{ key: 'readProperties', label: $t('IotDeviceDetail.trace.messageType.readProperty') }],
        defaultTarget: defaultService,
      },
    ]
  })

  const simulatorSession = computed<SimulatorSession>(() => {
    const current = device.value
    const online = current?.status === 'online' || current?.status === 'alarm'
    const traces = liveSimulatorTraces.value.length ? liveSimulatorTraces.value : buildSimulatorTraces()
    return {
      subjectId: current?.id ?? '',
      subjectName: current?.name ?? $t('DeviceAlarm.source.device'),
      connection: {
        online,
        connectionCount: online ? 1 : 0,
        connectionAddress: current?.gatewayName ? `${current.gatewayName} / ${current.identifier}` : current?.identifier ?? '',
        accessMode: current?.accessMode ?? '-',
        protocol: current?.productName ?? '-',
        connectedAt: online ? current?.lastSeen ?? '' : '',
        lastCommunicatedAt: current?.lastSeen ?? '',
        pendingMessages: current?.status === 'no-data' ? 2 : 0,
      },
      presets: simulatorPresets.value,
      traces,
      logs: buildSimulatorLogs(traces),
      selectedTraceId: traces[0]?.traceId ?? '',
    }
  })

  const simulatorActivePreset = computed(() => {
    return simulatorSession.value.presets.find((item) => item.mode === simulatorActiveMode.value) ?? simulatorSession.value.presets[0]
  })

  const selectedSimulatorTrace = computed(() => {
    return simulatorSession.value.traces.find((item) => item.traceId === simulatorSelectedTraceId.value) ?? simulatorSession.value.traces[0]
  })

  const simulatorTraceLogs = computed(() => {
    return simulatorSession.value.logs.filter((item) => item.traceId === selectedSimulatorTrace.value?.traceId)
  })

  const simulatorGeneratedAlarms = computed(() => device.value?.alarms.length ?? 0)

  const simulatorTargetLabel = computed(() => {
    if (simulatorActiveMode.value === 'service-call') return $t('IotDeviceDetail.commandInvokeModal.emptyHint')
    if (simulatorActiveMode.value === 'event-report') return $t('IotDeviceDetail.dataTable.selectEvent')
    return $t('IotSceneLinkage.placeholder.property')
  })

  watch(
    simulatorSession,
    (session) => {
      const preset = session.presets.find((item) => item.mode === simulatorActiveMode.value) ?? session.presets[0]
      simulatorActiveMode.value = preset?.mode ?? 'property-report'
      simulatorTarget.value = preset?.defaultTarget ?? ''
      simulatorPayload.value = preset?.payload ?? ''
      simulatorSelectedTraceId.value = session.selectedTraceId || session.traces[0]?.traceId || ''
    },
    { immediate: true },
  )

  const childDeviceRelations = computed(() => {
    return device.value?.relations.filter((relation) => /子设备|从设备|child/i.test(`${relation.label} ${relation.value} ${relation.hint}`)) ?? []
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

  const connectionCount = computed(() => getDeviceConnectionCount(device.value))
  const recordsCount = computed(() => (device.value?.alarms.length ?? 0) + (device.value?.logs.length ?? 0))
  const advancedCount = computed(() => deviceCommands.value.length + healthConnectionRules.value.length + healthDeviationProperties.value.length + (isGatewayDevice.value ? childDeviceCount.value : 0))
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

  function eventLevelFromSeverity(severity: string): RealtimeEventLevel {
    if (severity === 'urgent' || severity === 'high') return 'critical'
    if (severity === 'normal') return 'major'
    return 'info'
  }

  function getDeviceConnectionCount(current: IotDevice | null): number {
    return current && (current.status === 'online' || current.status === 'alarm') ? 1 : 0
  }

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

  function buildSimulatorPayload(mode: SimulatorActionMode, target: string) {
    const current = device.value
    const point = current?.telemetry.find((item) => item.key === target) ?? current?.telemetry[0]
    const payload = {
      deviceId: current?.identifier ?? current?.id ?? '',
      productName: current?.productName ?? '',
      target,
      timestamp: current?.lastSeen ?? $t('IotDeviceDetail.common.time.justNow'),
      data: mode === 'service-call'
        ? { service: target, params: { source: 'device-detail-simulator' } }
        : mode === 'event-report'
          ? { event: target, level: current?.risk === 'urgent' ? 'critical' : 'info', message: current?.summary ?? '' }
          : { [point?.key ?? target]: point?.value ?? '' },
    }
    return JSON.stringify(payload, null, 2)
  }

  function makeTraceSteps(traceId: string, direction: SimulatorDirection, status: SimulatorStatus, summary: string): SimulatorTraceStep[] {
    const now = device.value?.lastSeen ?? ''
    const ingressTitle = direction === 'uplink' ? $t('IotStandardModel.common.deviceReport') : $t('IotDeviceDetail.simulator.platformCommand')
    const egressTitle = direction === 'uplink' ? $t('IotDeviceDetail.simulator.platformStored') : $t('IotDeviceDetail.trace.operation.response')
    return [
      {
        id: `${traceId}-step-1`,
        title: ingressTitle,
        content: direction === 'uplink' ? $t('IotDeviceDetail.simulator.ingressContent') : $t('IotDeviceDetail.simulator.downlinkContent'),
        status: 'success',
        node: device.value?.gatewayName ?? $t('IotDeviceDetail.simulator.accessChannel'),
        happenedAt: now,
      },
      {
        id: `${traceId}-step-2`,
        title: $t('IotDeviceDetail.simulator.ruleProcessing'),
        content: summary,
        status,
        node: $t('IotDeviceDetail.simulator.ruleEngine'),
        happenedAt: now,
      },
      {
        id: `${traceId}-step-3`,
        title: egressTitle,
        content: direction === 'uplink' ? $t('IotDeviceDetail.simulator.uplinkCompleted') : $t('IotDeviceDetail.simulator.downlinkCompleted'),
        status: status === 'failed' ? 'waiting' : 'success',
        node: $t('IotDeviceDetail.simulator.deviceRuntime'),
        happenedAt: now,
      },
    ]
  }

  function buildSimulatorTraces(): SimulatorTrace[] {
    const current = device.value
    if (!current) return []
    const baseRows: Array<{
      id: string
      title: string
      direction: SimulatorDirection
      status: SimulatorStatus
      summary: string
      target: string
      request: Record<string, unknown>
      response: Record<string, unknown>
    }> = []

    const firstPoint = current.telemetry[0]
    if (firstPoint) {
      baseRows.push({
        id: `${current.id}-property-${firstPoint.key}`,
        title: $t('IotDeviceDetail.simulator.propertyReported', { name: firstPoint.name }),
        direction: 'uplink',
        status: firstPoint.status === 'critical' ? 'failed' : firstPoint.status === 'warning' ? 'running' : 'success',
        summary: `${firstPoint.value}${firstPoint.unit ?? ''} · ${firstPoint.hint}`,
        target: firstPoint.key,
        request: { [firstPoint.key]: firstPoint.value, unit: firstPoint.unit, at: firstPoint.updatedAt },
        response: { accepted: firstPoint.status !== 'critical', status: firstPoint.status },
      })
    }

    for (const alarm of current.alarms.slice(0, 2)) {
      baseRows.push({
        id: `${current.id}-alarm-${alarm.id}`,
        title: alarm.title,
        direction: 'uplink',
        status: alarm.severity === 'urgent' || alarm.severity === 'high' ? 'running' : 'success',
        summary: alarm.desc,
        target: alarm.subType,
        request: { event: alarm.subType, severity: alarm.severity, payload: alarm.payload },
        response: { accepted: true, generatedAlarm: true, status: alarm.status },
      })
    }

    const service = realtimeServices.value[0]
    if (service) {
      baseRows.push({
        id: `${current.id}-service-${service.identifier}`,
        title: service.name,
        direction: 'downlink',
        status: service.status === 'enabled' ? 'success' : 'waiting',
        summary: service.status === 'enabled' ? $t('IotDeviceDetail.simulator.readSuccess') : $t('IotDeviceDetail.simulator.deviceUnreachable'),
        target: service.identifier,
        request: { service: service.identifier, params: { deviceId: current.identifier } },
        response: { status: service.status === 'enabled' ? 'ack' : 'waiting', outputCount: service.outputCount },
      })
    }

    return baseRows.slice(0, 6).map((row, index) => {
      const traceId = `trace-${row.id}`
      const steps = makeTraceSteps(traceId, row.direction, row.status, row.summary)
      return {
        id: row.id,
        traceId,
        title: row.title,
        direction: row.direction,
        status: row.status,
        summary: row.summary,
        stepCount: steps.length,
        logCount: 3,
        duration: index === 0 ? '42ms' : `${80 + index * 36}ms`,
        requestPayload: JSON.stringify(row.request, null, 2),
        responsePayload: JSON.stringify(row.response, null, 2),
        steps,
      }
    })
  }

  function buildSimulatorLogs(traces: SimulatorTrace[]): SimulatorLog[] {
    return traces.flatMap((trace) => trace.steps.map((step, index) => ({
      id: `${step.id}-log`,
      time: step.happenedAt,
      level: step.status === 'failed' ? 'error' : step.status === 'waiting' ? 'warning' : index === 0 ? 'debug' : 'success',
      message: step.content,
      traceId: trace.traceId,
      node: step.node,
    })))
  }

  function selectSimulatorPreset(mode: SimulatorActionMode) {
    simulatorActiveMode.value = mode
    resetSimulatorPayload()
  }

  function resetSimulatorPayload() {
    simulatorTarget.value = simulatorActivePreset.value?.defaultTarget ?? ''
    simulatorPayload.value = simulatorActivePreset.value?.payload ?? ''
  }

  function openSimulatorTrace(traceId: string) {
    simulatorSelectedTraceId.value = traceId
    simulatorDrawerOpen.value = true
  }

  function openRelatedRules(todo: IotDeviceTodo) {
    activeRuleTodo.value = todo
    ruleInfoOpen.value = true
  }

  function openTodoHandler(todo: IotDeviceTodo) {
    handlingTodo.value = todo
    todoHandlerOpen.value = true
  }

  function formatAccessConfigValue(item: AccessConfigProperty, value: unknown): string {
    if (item.type?.type === 'enum') {
      const option = item.type.elements?.find((element) => `${element.value}` === `${value}`)
      return option?.text || (value == null || value === '' ? '--' : String(value))
    }
    if (item.type?.type === 'boolean') {
      if (`${value}` === `${item.type.trueValue}`) return item.type.trueText || $t('IotDeviceDetail.common.yes')
      if (`${value}` === `${item.type.falseValue}`) return item.type.falseText || $t('IotDeviceDetail.common.no')
    }
    return value == null || value === '' ? '--' : String(value)
  }

  function clearRealtimeStatusSubscription() {
    realtimeStatusSubscription.value?.unsubscribe?.()
    realtimeStatusSubscription.value = undefined
    realtimeStatusSubscriptionKey.value = ''
  }

  function clearRealtimePropertySubscription() {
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
    const property = realtimePropertyKeys.value.find((key) => key.toLowerCase() === rawProperty.toLowerCase()) || rawProperty
    const nextValue = value.formatValue ?? value.value ?? '--'
    const nextTime = value.timeString || formatApiTime(value.timestamp, $t('IotDeviceDetail.detail.noReport'))
    return {
      ...value,
      property,
      formatValue: nextValue,
      value: value.value,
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
    if (props.embedded && props.embedded.panel !== 'data') {
      clearRealtimeSubscriptions()
      return
    }
    const current = device.value
    const properties = detailContent.value ? [] : activeRealtimePropertyKeys.value
    if (!isCurrentLoad(context) || current?.id !== context.deviceId) return
    const productId = current.productKey || ''
    // 同一设备刷新无需重建订阅；回调只检查设备身份，避免被刷新版本永久失效。
    const isCurrentDevice = () => !disposed && device.value?.id === current.id
      && deviceId.value === current.id && projectId.value === context.projectId

    const statusSubscriptionKey = current.id
    if (realtimeStatusSubscriptionKey.value !== statusSubscriptionKey) {
      clearRealtimeStatusSubscription()
      realtimeStatusSubscriptionKey.value = statusSubscriptionKey
      realtimeStatusSubscription.value = subscribeDeviceStatus(current.id, (payload) => {
        if (!isCurrentDevice()) return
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
      realtimePropertySubscription.value = subscribeDeviceProperties(current.id, productId, properties, value => {
        if (isCurrentDevice()) handleRealtimePropertyValue(value)
      })
    }
  }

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
    syncLegacyMetadataDevice(device.value)
    realtimePropertyValues.value = {}
    propertyPageRealtimeKeys.value = []
    liveSimulatorTraces.value = []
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

  async function loadWorkbench(context = currentLoad()) {
    if (!isCurrentLoad(context)) return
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
    if (!isCurrentLoad(context)) return
    workbench.value = result.ok ? result.data : null
  }

  async function loadChildDevices(context = currentLoad()) {
    if (!isCurrentLoad(context)) return
    if (!device.value?.id || !isGatewayDevice.value) {
      childDeviceCount.value = 0
      return
    }
    const resp: any = await iotDeviceDetailRealApi.queryChildDevices({
      pageIndex: 0,
      pageSize: 100,
      terms: [{ column: 'parentId', value: device.value.id, termType: 'eq' }],
    })
    if (!isCurrentLoad(context)) return
    const rows = extractRows(resp?.result)
    childDeviceCount.value = Number(resp?.result?.total ?? resp?.result?.page?.total ?? rows.length)
  }

  async function runDiagnosis(context = currentLoad()) {
    if (!isCurrentLoad(context)) return
    const result = await iotDeviceService.getDeviceHealthDiagnosis(context.projectId, context.deviceId)
    if (!isCurrentLoad(context)) return
    healthDiagnosis.value = result.ok ? result.data : null
  }

  async function onCompleteTodo(todoId: string, action?: string) {
    todoBusyId.value = todoId
    await iotDeviceService.completeTodo(projectId.value, todoId, action)
    todoBusyId.value = ''
    await loadWorkbench()
  }

  async function onSnoozeTodo(todoId: string, action?: string) {
    todoBusyId.value = todoId
    await iotDeviceService.snoozeTodo(projectId.value, todoId, action)
    todoBusyId.value = ''
    await loadWorkbench()
  }

  async function onExecuteDeviceCommand(commandId: string, params: Record<string, any>) {
    commandBusy.value = true
    const result = await iotDeviceService.executeDeviceCommand({
      projectId: projectId.value,
      deviceId: deviceId.value,
      commandId,
      params,
    })
    commandBusy.value = false
    if (result.ok) commandExecution.value = result.data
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

  onScopeDispose(() => {
    disposed = true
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
    deviceId,
    healthPath,
    device,
    deviceUpdatePermission,
    detailContent,
    detailContentRef,
    onDetailContentChanged,
    workbench,
    healthDiagnosis,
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
    tagsExpandedOffset,
    actionBusyId,
    actionKind,
    canOpenProductDetail,
    accessDetailRef,
    activeTab,
    setActiveTab,
    primaryActiveTab,
    setPrimaryTab,
    processingSections,
    setInnerTab,
    openEditDrawer,
    ...parentDeviceLink,
    openProductDetail,
    ...parentDeviceLink,
    backToDeviceList,
    toggleDeviceEnabled,
    copyDeviceId,
    confirmDeleteDevice,
    deviceNameText,
    deviceSnText,
    productNameText,
    deviceTypeText,
    regionText,
    regionFullText,
    businessGroupText,
    businessGroupFullText,
    lastSeenText,
    isDeviceDisabled,
    deleteActionDisabled,
    productTemplate,
    thingModelTags,
    getTagKey,
    formatTagLine,
    formatTagTooltipValueOnly,
    toggleTagsExpanded,
    saveTags,
    canRemoveTag,
    removeTag,
    thingModelDefinition,
    overviewAccessSummary,
    categoryKey,
    categoryIcon,
    deviceTodos,
    activeRuleRows,
    ruleInfoTitle,
    ruleInfoSub,
    realtimeProperties,
    overviewRealtimeProperties,
    realtimeEvents,
    simulatorSession,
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
    loadAll,
  }
}

export type IotDeviceDetailViewState = UnwrapRef<ReturnType<typeof useIotDeviceDetailView>>
