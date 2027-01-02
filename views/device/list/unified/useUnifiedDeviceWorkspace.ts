import { computed, ref, watch, type Component, type Ref } from 'vue'
import { cloneDeep } from 'lodash-es'
import { Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { onlyMessage } from '@jetlinks-web/utils'
import { ResponsiveSplitter } from '@jetlinks-web-core/components'
import { useRoute } from 'vue-router'
import { useAuthStore, useMenuStore, useOrganizationScopeStore, useUserStore } from '@jetlinks-web-core/store'
import { useProductStore } from '../../../../store/product'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'
import { useIotDeviceGroupManagement } from '../hooks/useIotDeviceGroupManagement'
import { saveIotDeviceAreaGroupBindings } from '../hooks/iotDeviceAreaGroupBindings'
import { buildAreaTreeData } from '../hooks/iotAreaTreeOptions'
import { buildDeviceGroupTreeData } from '../hooks/iotDeviceGroupTreeOptions'
import type { IotAddDeviceCreatedPayload } from '../hooks/useIotAddDeviceDrawer'
import type { DeviceScopeKind, UnifiedDeviceResultsModel } from './deviceListPresentation'
import { getDeviceListRouteContext, getIotDeviceListMenuCode, resolveIotProjectId, resolveOnboardingProductId } from '../hooks/useIotDeviceRouting'
import type { DeviceGroup } from '../../../../api/deviceGroup'
import { useUnifiedDeviceList } from './useUnifiedDeviceList'
import { useDeviceListChannelSupport } from './useDeviceListChannelSupport'
import { isSaaS } from '@jetlinks-web-core/utils/consts'
import { useUnifiedDeviceActions } from './useUnifiedDeviceActions'
import { useUnifiedDeviceBatchNavigation } from './useUnifiedDeviceBatchNavigation'
import { useHomeAgentFeatureEntry } from '@jetlinks-web-core/layout/components/AiChat/useHomeAgentFeatureEntry'
import { DEVICE_ONBOARDING_CAPABILITY_ID } from '@device-manager-ui/agentCapabilities/deviceGuidance/homeAgentProvider'
import { getProductDeviceListMenuCode, type DeviceListProvider, type UnifiedDevice } from '../../../../deviceListProvider'
import { IOT_UNBOUND_AREA_SCOPE_ID, IOT_UNASSIGNED_GROUP_SCOPE_ID, IOT_ALL_BOUND_AREAS_SCOPE_ID, IOT_ALL_ASSIGNED_GROUPS_SCOPE_ID } from '../hooks/iotDeviceScopeTerms'

// Optional monitor payloads are owned by the registered monitor component.
type GatewayMetricsLoader = (targets: Readonly<Ref<Array<{ id: string; deviceId: string; productId?: string }>>>) => { metricsMap: Record<string, unknown> }

export function useUnifiedDeviceWorkspace(gateway?: DeviceListProvider, video = false) {
const { t } = useI18n()
const route = useRoute()
const guideProjectId = computed(() => resolveIotProjectId(route, ''))
const deviceMenuCode = computed(() => gateway?.menuCode || getIotDeviceListMenuCode(route))
const authStore = useAuthStore()
// 兼容历史菜单编码，但菜单访问不能代替操作按钮授权。
function canDeviceBatchAction(action: 'add' | 'update' | 'delete' | 'enable' | 'export' | 'import' | 'syncStatus') {
  const menuCodes = getDeviceListRouteContext(route) || deviceMenuCode.value === 'iot-user-edge-node-list'
    ? [deviceMenuCode.value]
    : [deviceMenuCode.value, 'iot-user-device-list', 'iot-user/device/list', 'device/Instance']
  const actionCodes = action === 'enable' ? ['enable', 'action'] : [action === 'syncStatus' ? 'action' : action]
  return actionCodes.some(actionCode =>
    menuCodes.some(menuCode => authStore.hasPermission(`${menuCode}:${actionCode}`)),
  )
}
const canConfigureGatewayPlugins = computed(() => authStore.hasPermission('iot-user-edge-node-list:update'))
const list = useUnifiedDeviceList(gateway, video)
const { providers, activeType, activeProvider, scope, baseTerms, filterTerms, filterFields, commonFilterFields, searchTerms, hasSearch, status, rows, total, loading, error, statusCounts, selectedIds, batchMode, providerOf, search, changeStatus, refresh, clearBatchSelection } = list
const channelSupported = useDeviceListChannelSupport(activeProvider)
const gatewayMonitorCell = gateway && moduleRegistry.getResourceItem<Component>('edge-master-ui', 'components', 'GatewayDeviceMonitorCell')
const useGatewayMetrics = gateway && moduleRegistry.getResourceItem<GatewayMetricsLoader>('edge-master-ui', 'hooks', 'useGatewayRuntimeMetricsLoader')
const visibleIds = ref<string[]>([])
const gatewayMetricTargets = computed(() => activeType.value === 'gateway'
  ? rows.value.filter(device => visibleIds.value.includes(device.id)).map(device => ({ id: device.id, deviceId: device.id, productId: device.productId })) : [])
const gatewayMetrics = useGatewayMetrics?.(gatewayMetricTargets)
const { sidebarProps, spaceAreaSupported, loading: scopeLoading, loadError: scopeLoadError, handleScopeChange } = scope
const scopePanel = ref<InstanceType<typeof ResponsiveSplitter>>()
const { projectId, editing, editOpen, drawerAllowed, initialProductId, initialTemplateId, productOnboardingDeviceCreation, createDrawerOptions, createEntry, guideRequest, canCreate, openCreate, detailDevice, busy, selected, rowActions, canToggle, allowed, openDetail, edit, toggle, remove, canDelete, batchToggle, batchRemove, batchOperation, assignmentError, assignAreaOpen, assignGroupOpen, assignArea, assignGroup, deviceImportOpen, deviceImportProductId, productOnboardingDeviceImport, openDeviceImport, enableOnboardedDeviceAndOpenAccess } = useUnifiedDeviceActions(rows, selectedIds, clearBatchSelection, providerOf, refresh, activeProvider, canDeviceBatchAction, {
  deviceMenuCode, batchMode, rememberList: list.rememberList,
})
const { openBatchPage, canConfigureGatewayAlgorithms } = useUnifiedDeviceBatchNavigation({ activeType, selected, searchTerms, filterFields, syncGatewayStatus })
const configurationRequest = ref(0)

// 私有化网关由产品抽屉直接创建；完成后单独通知待办引导，不能复用 SaaS 的扫码请求。
function handleDeviceCreated(payload?: IotAddDeviceCreatedPayload) {
  refresh()
  if (productOnboardingDeviceCreation.value && payload?.deviceId && canDeviceBatchAction('enable')) {
    const deviceName = payload.deviceName || payload.deviceId
    Modal.confirm({
      title: t('IotDeviceList.onboarding.enableDevice.title'),
      content: t('IotDeviceList.onboarding.enableDevice.content', { name: deviceName }),
      okText: t('IotDeviceList.onboarding.enableDevice.confirm'),
      cancelText: t('IotDeviceList.onboarding.enableDevice.later'),
      onOk: async () => {
        try {
          await enableOnboardedDeviceAndOpenAccess(payload)
          onlyMessage(t('IotDeviceDetail.detail.enabledMessage', { name: deviceName }))
        } catch (error) {
          onlyMessage(error instanceof Error ? error.message : t('UnifiedDeviceList.actionFailed'), 'error')
          throw error
        }
      },
    })
  }
  if (activeProvider.value?.id === 'gateway' && createDrawerOptions.value?.productOnly) {
    configurationRequest.value++
  }
}

const syncVisible = computed(() => !!batchOperation.model.value)
const deviceExportOpen = ref(false)
const bulkQuery = ref<{ terms: typeof filterTerms.value }>({ terms: [] })
watch(projectId, () => {
  deviceExportOpen.value = false
  if (!batchOperation.running.value) batchOperation.close()
})
const scopeReady = computed(() => !list.providersPending.value && !scopeLoading.value && !scopeLoadError.value &&
  !(scope.scopeType.value === 'area' && scope.scopeId.value && spaceAreaSupported.value !== true))
const bulkDisabled = computed(() => !scopeReady.value || busy.value || syncVisible.value)

// 列表请求和批量入口必须使用同一份已就绪范围。等待期间切换查询时放弃原操作。
async function openFilteredAction(action: 'enable' | 'syncStatus' | 'export') {
  if (bulkDisabled.value || !canDeviceBatchAction(action)) return
  const filter = filterTerms.value, category = baseTerms.value, project = projectId.value
  try {
    await scope.ensureReady()
  } catch {
    return
  }
  if (bulkDisabled.value || !canDeviceBatchAction(action) || filter !== filterTerms.value ||
    category !== baseTerms.value || project !== projectId.value) return
  const terms = [...category, ...filter]
  if (action === 'export') {
    bulkQuery.value = { terms: cloneDeep(terms) }
    deviceExportOpen.value = true
    return
  }
  batchOperation.open({ action: action === 'enable' ? 'enable' : 'sync', terms,
    scopeLabel: t('DeviceBatch.queryScope', { scope: scopeTitle.value }) })
}
function syncGatewayStatus() {
  void openFilteredAction('syncStatus')
}
function handleBatchChanged() {
  clearBatchSelection()
  refresh()
}
function handleBatchMenuClick({ key }: { key: string | number }) {
  if (key === 'export') {
    void openFilteredAction('export')
    return
  }
  if (key === 'import') {
    if (isSaaS || !canDeviceBatchAction('import')) return
    openDeviceImport()
    return
  }
  if (key === 'activateAll') {
    void openFilteredAction('enable')
    return
  }
  if (key === 'plugins' && (activeType.value !== 'gateway' || !canConfigureGatewayPlugins.value)) return
  openBatchPage({ key })
}
function handleDeviceImportSaved() {
  deviceImportOpen.value = false
  refresh()
}
const { canAddGroup, canUpdateGroup, canDeleteGroup, deleteGroup, groupDialogError, groupDialogMode, groupDialogOpen, groupEditing, groupSaving, groupMoving, moveGroup, openCreateChildGroup, openCreateGroup, openEditGroup, saveGroup } = useIotDeviceGroupManagement({
  getActiveScope: () => ({ type: scope.scopeType.value, id: scope.scopeId.value }), reloadGroups: scope.reloadGroups, changeScope: handleScopeChange,
  getGroups: () => sidebarProps.value.groups,
})

// Use the actual button's availability; opening guidance must never overwrite another form.
function openCreateDrawer() {
  if (!canDeviceBatchAction('add')) return false
  if (busy.value || createEntry.value || detailDevice.value || assignAreaOpen.value || assignGroupOpen.value || groupDialogOpen.value || syncVisible.value) return false
  if (editOpen.value) return !editing.value
  if (activeType.value !== 'device') return false
  editing.value = null
  createDrawerOptions.value = undefined
  editOpen.value = true
  return true
}
if (!gateway && !video) {
  const menu = useMenuStore()
  const products = useProductStore()
  const user = useUserStore()
  const organization = useOrganizationScopeStore()
  useHomeAgentFeatureEntry(DEVICE_ONBOARDING_CAPABILITY_ID, from => {
    const alreadyOpen = editOpen.value
    if (!openCreateDrawer()) return false
    // 已打开的草稿原样复用，不能因第二次进入而触发 initialProductId 监听重置表单。
    if (alreadyOpen) return true
    const id = resolveOnboardingProductId(from, projectId.value, products.current)
    if (!id) return true
    const owner = user.userInfo.id
    const revision = organization.revision
    const path = route.fullPath
    const project = projectId.value
    const canPreselectProduct = (candidate: string) => candidate === id && !!owner && user.userInfo.id === owner
      && user.isCurrentSession() && organization.revision === revision && route.fullPath === path
      && projectId.value === project && activeType.value === 'device'
      && menu.hasMenu('device/Product') && authStore.hasPermission('device/Product:view')
      && getProductDeviceListMenuCode(products.current.accessProvider) === 'iot-user-device-list'
      && resolveOnboardingProductId(from, project, products.current) === id
    if (canPreselectProduct(id)) {
      createDrawerOptions.value = { canPreselectProduct }
      initialProductId.value = id
    }
    return true
  })
}
function confirmDeleteGroup(group: DeviceGroup) {
  if (!canDeleteGroup.value) return
  Modal.confirm({ title: t('IotDeviceList.scope.deleteGroup'), onOk: () => deleteGroup(group) })
}
// a-segmented 负责切换动效，重复点击当前项则清除筛选，回到 all。
const statusTones: Record<string, 'success' | 'error' | 'default'> = { online: 'success', offline: 'error', disabled: 'default' }
// 顶层 label 会覆盖 Ant Design Vue 的 #label 插槽，文案只放在 title 和 payload 中。
const statusOptions = computed(() => ['online', 'offline', 'disabled'].map(value => {
  const label = t(`UnifiedDeviceList.${value}`)
  return {
    value,
    title: label,
    payload: {
      label,
      tone: statusTones[value],
      count: statusCounts.value[value],
      loading: list.statusCountsLoading.value,
    },
  }
}))

// 只在标签点击时检查原选中态，跳过标签转发给 input 的点击，避免新选项立即被清除。
function handleStatusSegmentedClick(event: MouseEvent) {
  if (event.target instanceof HTMLInputElement) return
  const item = event.target instanceof Element ? event.target.closest('.ant-segmented-item') : null
  const input = item?.querySelector<HTMLInputElement>('input.ant-segmented-item-input')
  if (input?.checked && status.value !== 'all') {
    event.preventDefault()
    changeStatus(status.value)
  }
}

// 已选中的单选框不会触发 change，允许键盘用户再次激活以取消筛选。
function handleStatusSegmentedKeydown(event: KeyboardEvent) {
  if ((event.key === ' ' || event.key === 'Enter') && event.target instanceof HTMLInputElement
    && event.target.checked && status.value !== 'all') {
    event.preventDefault()
    changeStatus(status.value)
  }
}

const scopeTitle = computed(() => {
  const id = scope.scopeId.value
  if (!id) return t(gateway ? 'UnifiedDeviceList.allGateways' : 'IotDeviceList.scope.allAreas')
  if (id === IOT_UNBOUND_AREA_SCOPE_ID) return t('IotDeviceList.scope.unboundArea')
  if (id === IOT_UNASSIGNED_GROUP_SCOPE_ID) return t('IotDeviceList.scope.unassignedGroup')
  if (id === IOT_ALL_BOUND_AREAS_SCOPE_ID) return t('IotDeviceList.scope.rootAreas')
  if (id === IOT_ALL_ASSIGNED_GROUPS_SCOPE_ID) return t('IotDeviceList.scope.rootGroups')
  return (scope.scopeType.value === 'area' ? sidebarProps.value.areas : sidebarProps.value.groups).find(item => item.id === id)?.name || id
})
function updateVisibleIds(ids: string[]) {
  list.updateVisible(ids)
  if (ids.join('|') !== visibleIds.value.join('|')) visibleIds.value = ids
}
function updateReadingIndex(index: number, offset = 0) { list.readingIndex.value = index; list.readingOffset.value = offset }
function selectDevices(ids: string[]) { selectedIds.value = ids; batchMode.value = ids.length > 0 }
function openDeviceDetail(device: UnifiedDevice) {
  list.rememberList()
  openDetail(device)
}
async function saveDeviceScope(device: UnifiedDevice, kind: DeviceScopeKind, ids: string[]) {
  if (busy.value || !authStore.hasPermission(`${deviceMenuCode.value}:update`)) throw new Error(t('UnifiedDeviceList.unavailable'))
  if (kind === 'area' && spaceAreaSupported.value !== true) throw new Error(t('UnifiedDeviceList.unavailable'))
  busy.value = true
  try {
    await saveIotDeviceAreaGroupBindings({ deviceId: device.id, deviceName: device.name, productName: device.productName, state: device.status,
      ...(kind === 'area' ? { areaId: ids[0] } : { groupIds: ids, previousGroupIds: device.groupBindings?.map(group => group.id) || [] }),
    })
    refresh()
  } finally {
    busy.value = false
  }
}
const resultsModel = computed<UnifiedDeviceResultsModel>(() => ({
  rows: rows.value, total: list.hasLoaded.value ? total.value : undefined, totalLoading: list.statusCountsLoading.value,
  selectedIds: selectedIds.value, loading: loading.value, loadingMore: list.loadingMore.value,
  error: error.value, appendError: list.appendError.value, hasMore: list.hasMore.value, hasSearch: hasSearch.value,
  hasDetailEnrich: Boolean(activeProvider.value.enrich),
  details: list.details.value, runtime: list.runtime.value, revision: list.revision.value, readingIndex: list.readingIndex.value, readingOffset: list.readingOffset.value,
  activeType: activeType.value, showCategory: activeType.value === 'device' && providers.value.length > 1,
  categoryLabels: Object.fromEntries(providers.value.map(provider => [provider.id, provider.label()])),
  showArea: spaceAreaSupported.value !== false, showChannel: channelSupported.value === true,
  monitorCell: gatewayMonitorCell, monitorMetrics: gatewayMetrics?.metricsMap || {},
  stateAction: { allowed: canToggle.value, disabled: rowActions.value.disabled },
  rowActions: rowActions.value,
  scopeEditor: { allowed: authStore.hasPermission(`${deviceMenuCode.value}:update`), disabled: busy.value || batchMode.value,
    loading: scopeLoading.value, error: scopeLoadError.value ? t('UnifiedDeviceList.loadFailed') : '',
    areas: buildAreaTreeData(sidebarProps.value.areas), groups: buildDeviceGroupTreeData(sidebarProps.value.groups), save: saveDeviceScope },
}))

return { t, guideProjectId, deviceMenuCode, list, activeType, activeProvider, scope, filterFields, commonFilterFields, searchTerms, hasSearch, status, rows, total, loading, error, selectedIds, batchMode, providerOf, search, changeStatus, refresh, gatewayMonitorCell, gatewayMetrics, sidebarProps, spaceAreaSupported, scopeLoading, scopeLoadError, handleScopeChange, scopePanel, projectId, editing, editOpen, drawerAllowed, initialProductId, initialTemplateId, createDrawerOptions, createEntry, guideRequest, canCreate, openCreate, detailDevice, busy, selected, openDetail, edit, toggle, remove, canDelete, batchToggle, batchRemove, batchOperation, assignmentError, assignAreaOpen, assignGroupOpen, assignArea, assignGroup, deviceImportOpen, deviceImportProductId, productOnboardingDeviceImport, configurationRequest, deviceExportOpen, bulkQuery, bulkDisabled, canAddGroup, canUpdateGroup, canDeleteGroup, groupDialogError, groupDialogMode, groupDialogOpen, groupEditing, groupSaving, groupMoving, moveGroup, openCreateChildGroup, openCreateGroup, openEditGroup, saveGroup, statusOptions, handleStatusSegmentedClick, handleStatusSegmentedKeydown, canDeviceBatchAction, canConfigureGatewayPlugins, canConfigureGatewayAlgorithms, handleDeviceCreated, handleBatchChanged, handleBatchMenuClick, handleDeviceImportSaved, openCreateDrawer, confirmDeleteGroup, scopeTitle, resultsModel, updateVisibleIds, updateReadingIndex, selectDevices, openDeviceDetail }
}
