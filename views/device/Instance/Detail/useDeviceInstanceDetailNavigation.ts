import { computed, type ComputedRef, type Ref } from 'vue'
import type { useRoute, useRouter } from 'vue-router'
import type { useRouterParams } from '@jetlinks-web/hooks'
import { EventEmitter } from '@jetlinks-web/utils'
import { isNoCommunity } from '@jetlinks-web-core/utils/utils'
import { isApplyDashboard } from '@device-manager-ui/utils/dashboardProject'
import { deviceProcessingEntry, deviceProcessingEntryKey, getDeviceProcessingSections, resolveDeviceProcessingEntry } from '../../components/deviceProcessingTabs'
import { tabs } from './asyncComponent'
import { normalizeDeviceAgentTabKey, type DeviceAgentVisibleTab } from './deviceInstanceDetailAgentConfig'
import { SKELETON_TAB_FIRST_KEY, SKELETON_TAB_LIST, buildDeviceDetailBuiltinTabs, buildDeviceDetailContentStyle, orderBuiltinDeviceDetailTabs, resolveDefaultDeviceDetailTabKey, type DeviceDetailTabOption, type DeviceDetailTranslateFn } from './deviceInstanceDetailPresentation'
import type { DeviceDetailTabProvider } from '../../../../deviceDetailProvider'
import type { useInstanceStore } from '../../../../store/instance'
import type { useAuthStore, useSystemStore, useUserStore } from '@jetlinks-web-core/store'

export interface UseDeviceInstanceDetailNavigationOptions {
  builtinTabList: Ref<DeviceDetailTabOption[]>
  mergedOptions: Ref<DeviceDetailTabOption[]> | ComputedRef<DeviceDetailTabOption[]>
  registeredTabs: ComputedRef<DeviceDetailTabProvider[]> | Ref<DeviceDetailTabProvider[]>
  instanceStore: ReturnType<typeof useInstanceStore>
  resolvedDeviceId: ComputedRef<string>
  detailPageLoading: Ref<boolean>
  detailError: Ref<string>
  isActive: () => boolean
  isReadyHost?: () => boolean
  getActivationEpoch?: () => number
  route: ReturnType<typeof useRoute>
  router: ReturnType<typeof useRouter>
  routerParams: ReturnType<typeof useRouterParams>
  system: ReturnType<typeof useSystemStore>
  permissionStore: ReturnType<typeof useAuthStore>
  userStore: ReturnType<typeof useUserStore>
  t: DeviceDetailTranslateFn
}

/**
 * Navigation 只派生内置/扩展页签并写入共享 tabActiveKey，详情请求和订阅归 Session。
 * 路由同步与切换入口都要求宿主已验收就绪，离开确认使用设备 ID、activation epoch 和一次性票据。
 * useDeviceDetailTabs 是存量共享注册模块，本 Hook 不拥有其内部能力探测或资源，仅在当前宿主有效时消费结果。
 */
export function useDeviceInstanceDetailNavigation(options: UseDeviceInstanceDetailNavigationOptions) {
  const {
    builtinTabList, mergedOptions, registeredTabs, instanceStore, resolvedDeviceId, detailPageLoading, detailError,
    isActive, route, router, routerParams, system, permissionStore, userStore, t,
  } = options
  const isReadyHost = options.isReadyHost || (() => isActive() && !detailPageLoading.value && !detailError.value && Boolean(resolvedDeviceId.value))
  const getActivationEpoch = options.getActivationEpoch || (() => 0)
  const extensionTabs = computed(() => registeredTabs.value.filter(tab => !Object.prototype.hasOwnProperty.call(tabs, tab.key)))
  const activeExtension = computed(() => extensionTabs.value.find(tab => tab.key === instanceStore.tabActiveKey))
  const activeBuiltinComponent = computed(() => tabs[instanceStore.tabActiveKey as keyof typeof tabs])
  const builtinOrderedOptions = computed(() => orderBuiltinDeviceDetailTabs(mergedOptions.value))
  const orderedOptions = computed<DeviceDetailTabOption[]>(() => [
    ...builtinOrderedOptions.value,
    ...extensionTabs.value.map(tab => ({ key: tab.key, tab: tab.label() })),
  ])
  const processingSections = computed(() => getDeviceProcessingSections(
    'AlarmConfig',
    builtinOrderedOptions.value.some(tab => tab.key === 'AlarmConfig'),
    extensionTabs.value.some(tab => tab.key === 'metrics'),
  ))
  const pageContainerTabList = computed(() => detailPageLoading.value
    ? [...SKELETON_TAB_LIST]
    : orderedOptions.value.flatMap(item => {
      if (deviceProcessingEntryKey(item.key, processingSections.value) !== deviceProcessingEntry.key) return [item]
      return item.key === processingSections.value[0]?.key
        ? [{ key: deviceProcessingEntry.key, tab: t(deviceProcessingEntry.labelKey) }]
        : []
    }))
  const pageContainerTabActiveKey = computed(() => detailPageLoading.value
    ? SKELETON_TAB_FIRST_KEY
    : deviceProcessingEntryKey(instanceStore.tabActiveKey, processingSections.value))
  const contentStyle = computed(() => buildDeviceDetailContentStyle({
    hasMultiProcessingSections: processingSections.value.length > 1,
    isProcessingEntryActive: pageContainerTabActiveKey.value === deviceProcessingEntry.key,
    hasActiveExtension: Boolean(activeExtension.value),
    activeTabKey: instanceStore.tabActiveKey,
  }))
  const agentVisibleTabs = computed<DeviceAgentVisibleTab[]>(() => orderedOptions.value
    .filter(item => item.key && item.key !== 'Info' && (
      Object.prototype.hasOwnProperty.call(tabs, item.key) || extensionTabs.value.some(tab => tab.key === item.key)
    ))
    .map(item => ({ key: String(item.key), label: String(item.tab || item.label || item.title || item.key) })))
  const hasTab = (key: string) => orderedOptions.value.some(item => item.key === key)
  const rebuildBuiltinTabs = () => {
    builtinTabList.value = buildDeviceDetailBuiltinTabs({
      device: instanceStore.current,
      showThreshold: Boolean(system.showThreshold),
      isNoCommunity: Boolean(isNoCommunity),
      isAdmin: Boolean(userStore.isAdmin),
      applyDashboard: isApplyDashboard(),
      hasPermission: code => permissionStore.hasPermission(code),
      t,
    })
  }
  const resolveDefaultTabKey = (requestedTab?: string) => resolveDefaultDeviceDetailTabKey({
    orderedTabs: orderedOptions.value,
    stateValue: instanceStore.current?.state?.value,
    requestedTab,
    normalizeTabKey: value => normalizeDeviceAgentTabKey(value, agentVisibleTabs.value),
  })
  const applyDefaultTabFromRoute = () => {
    const requested = typeof route.query.tab === 'string'
      ? route.query.tab
      : (routerParams.params.value as Record<string, unknown> | undefined)?.tab as string | undefined
    instanceStore.tabActiveKey = resolveDefaultTabKey(requested)
  }
  let leaveTicketVersion = 0
  let leaveTicketConsumed = true
  let leaveTicketSource = ''
  let leaveTicketEpoch = -1
  let leaveTicketDeviceId = ''
  const invalidatePendingLeave = () => {
    leaveTicketVersion += 1
    leaveTicketConsumed = true
    leaveTicketSource = ''
    leaveTicketEpoch = -1
    leaveTicketDeviceId = ''
  }
  const onTabChange = (entry: string, writeQuery = true) => {
    if (!isReadyHost()) return
    if (entry === deviceProcessingEntry.key && entry === pageContainerTabActiveKey.value) return
    const key = resolveDeviceProcessingEntry(entry, processingSections.value)
    if (!key || detailPageLoading.value || !hasTab(key)) return
    if (writeQuery && instanceStore.tabActiveKey === 'AlarmConfig' && key !== 'AlarmConfig' && route.query.tab !== key) {
      invalidatePendingLeave()
      void router.replace({ query: { ...route.query, tab: key } })
      return
    }
    const deviceId = resolvedDeviceId.value
    const activationEpoch = getActivationEpoch()
    const sourceTab = instanceStore.tabActiveKey === 'Metadata' || instanceStore.tabActiveKey === 'Child' ? instanceStore.tabActiveKey : ''
    const ticketVersion = ++leaveTicketVersion
    leaveTicketConsumed = !sourceTab
    leaveTicketSource = sourceTab
    leaveTicketEpoch = activationEpoch
    leaveTicketDeviceId = deviceId
    const applyTab = () => {
      if (!isReadyHost() || deviceId !== resolvedDeviceId.value || activationEpoch !== getActivationEpoch() || !hasTab(key)) return
      if (sourceTab) {
        if (ticketVersion !== leaveTicketVersion || leaveTicketConsumed || leaveTicketSource !== sourceTab
          || leaveTicketEpoch !== activationEpoch || leaveTicketDeviceId !== deviceId) return
        leaveTicketConsumed = true
      }
      instanceStore.tabActiveKey = key
      if (writeQuery && route.query.tab !== key) void router.replace({ query: { ...route.query, tab: key } })
    }
    if (sourceTab === 'Metadata') EventEmitter.emit('MetadataTabs', applyTab)
    else if (sourceTab === 'Child') EventEmitter.emit('ChildTabs', applyTab)
    else applyTab()
  }
  const syncRouteTab = () => {
    if (!isReadyHost()) return
    const requested = typeof route.query.tab === 'string'
      ? route.query.tab
      : (routerParams.params.value as Record<string, unknown> | undefined)?.tab as string | undefined
    const next = resolveDefaultTabKey(requested)
    if (next !== instanceStore.tabActiveKey) onTabChange(next, false)
  }

  return {
    view: { pageContainerTabList, pageContainerTabActiveKey, processingSections, contentStyle, onTabChange, activeExtension, activeBuiltinComponent },
    orderedOptions,
    agentVisibleTabs,
    hasTab,
    rebuildBuiltinTabs,
    applyDefaultTabFromRoute,
    syncRouteTab,
    invalidatePendingLeave,
  }
}
