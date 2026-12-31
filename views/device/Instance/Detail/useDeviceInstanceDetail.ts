import {
  computed,
  onActivated,
  onDeactivated,
  onMounted,
  markRaw,
  ref,
  useSlots,
  watch,
  type UnwrapRef,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useRouterParams } from '@jetlinks-web/hooks'
import { useRegistryOptions } from '@jetlinks-web-core/hooks'
import { useAuthStore, useMenuStore, useSystemStore, useUserStore } from '@jetlinks-web-core/store'
import { useDeviceDetailTabs } from '../../list/hooks/useDeviceDetailTabs'
import { resolveIotProjectId } from '../../list/hooks/useIotDeviceRouting'
import { useInstanceStore } from '../../../../store/instance'
import { useDeviceMetadataReferences } from './useDeviceMetadataReferences'
import { useDeviceInstanceDetailAgent } from './useDeviceInstanceDetailAgent'
import { useDeviceInstanceDetailHeader } from './useDeviceInstanceDetailHeader'
import { useDeviceInstanceDetailNavigation } from './useDeviceInstanceDetailNavigation'
import { useDeviceInstanceDetailSession, type DeviceInstanceDetailOptions } from './useDeviceInstanceDetailSession'
import {
  DEVICE_DETAIL_STATUS_MAP,
  EDGE_GATEWAY_ACCESS_PROVIDERS,
  TAG_PREVIEW_COUNT,
  createInitDeviceDetailTabs,
  type DeviceDetailTabOption,
} from './deviceInstanceDetailPresentation'

export type { DeviceInstanceDetailOptions }

/**
 * 平级领域编排导览：Session 独占详情加载、Store 所有权、状态 WS 与 KeepAlive 停用恢复，Navigation 只负责内置/扩展页签合并、权限和路由守卫，Header 只负责名称、头像、标签及启停断连动作，Agent 只负责传统详情 AI 会话和工具参数。
 * 既有平级模块 useDeviceMetadataReferences 仅派生元数据引用，useDeviceDetailTabs 为存量共享注册模块（内部保留 useMetricSupport 能力探测），useRegistryOptions 仅合并注册配置；deviceInstanceDetailPresentation 与 deviceInstanceDetailAgentConfig 是无副作用的展示/配置工厂。
 * 数据从全局上下文进入各领域模块，再由 Session 的设备身份驱动 Navigation、Header、Agent，主 Hook 不在模块间转发状态；KeepAlive 停用先由 Session 作废请求并退订，再由 Navigation 作废待确认票据、Header 清理交互态、Agent 暂停会话；恢复命中缓存时先重建订阅，再由 Navigation 补同步路由、Agent 恢复参数。卸载按注册顺序由 Session 先截断共享请求并清理 Store owner，Agent 与 Header 随后释放各自资源。
 */
export function useDeviceInstanceDetail(
  options: Readonly<DeviceInstanceDetailOptions>,
  onChanged?: (deviceId: string) => void,
) {
  const { t: $t } = useI18n()
  const menuStore = useMenuStore()
  const userStore = useUserStore()
  const system = useSystemStore()
  const route = useRoute()
  const router = useRouter()
  const routerParams = useRouterParams()
  const instanceStore = useInstanceStore()
  const permissionStore = useAuthStore()
  const slots = useSlots()
  const statusMap: ReadonlyMap<string, 'default' | 'warning' | 'success' | 'error' | 'processing'> = DEVICE_DETAIL_STATUS_MAP as ReadonlyMap<string, 'default' | 'warning' | 'success' | 'error' | 'processing'>
  const builtinTabList = ref<DeviceDetailTabOption[]>(createInitDeviceDetailTabs($t))

  const session = useDeviceInstanceDetailSession({
    options,
    instanceStore,
    route,
    t: $t,
    onChanged,
    onBeforeLoadPage: id => { navigation.invalidatePendingLeave(); header.resetForDeviceChange(); agent.prepare(id) },
    onPageLoaded: () => { navigation.rebuildBuiltinTabs(); navigation.applyDefaultTabFromRoute(); header.syncEditableName(); agent.sync() },
    onRefreshed: () => navigation.rebuildBuiltinTabs(),
    shouldRefreshChild: () => Boolean(navigation.view.activeExtension.value || instanceStore.tabActiveKey === 'Child'),
  })
  const extensionDevice = computed(() => session.getReadyDevice() || null)
  const registeredTabs = useDeviceDetailTabs(extensionDevice)
  const { mergedOptions } = useRegistryOptions<DeviceDetailTabOption>({ baseOptions: builtinTabList, code: 'detail-tabs' })
  const navigation = useDeviceInstanceDetailNavigation({
    builtinTabList,
    mergedOptions,
    registeredTabs,
    instanceStore,
    resolvedDeviceId: session.view.resolvedDeviceId,
    detailPageLoading: session.view.detailPageLoading,
    detailError: session.view.detailError,
    isActive: session.isActive,
    isReadyHost: session.isReadyHost,
    getActivationEpoch: session.getActivationEpoch,
    route,
    router,
    routerParams,
    system,
    permissionStore,
    userStore,
    t: $t,
  })
  const deviceMetadataReferences = useDeviceMetadataReferences({ device: computed(() => session.getReadyDevice() || {}), t: $t })
  const agent = useDeviceInstanceDetailAgent({
    enabled: () => !options.contentOnly,
    isActive: session.isActive,
    getDevice: () => instanceStore.current,
    getReadyDevice: session.getReadyDevice,
    getResolvedDeviceId: () => session.view.resolvedDeviceId.value,
    getProjectId: () => resolveIotProjectId(route),
    getSessionEpoch: session.getSessionEpoch,
    getVisibleTabs: () => navigation.agentVisibleTabs.value,
    hasTab: navigation.hasTab,
    onNavigateTab: tabKey => navigation.view.onTabChange(tabKey),
    referenceProviders: deviceMetadataReferences.referenceProviders,
    composerAddActions: deviceMetadataReferences.composerAddActions,
    t: $t,
  })
  const header = useDeviceInstanceDetailHeader({
    instanceStore,
    menuStore,
    resolvedDeviceId: session.view.resolvedDeviceId,
    isActive: session.isActive,
    isReadyHost: session.isReadyHost,
    getReadyDevice: session.getReadyDevice,
    getSessionEpoch: session.getSessionEpoch,
    getActivationEpoch: session.getActivationEpoch,
    refreshAfterWrite: session.refreshAfterWrite,
    t: $t,
  })

  onMounted(() => { if (session.view.resolvedDeviceId.value) void session.loadDetail() })
  onDeactivated(() => { if (!session.deactivate()) return; navigation.invalidatePendingLeave(); header.resetOnDeactivate(); agent.pause() })
  onActivated(() => {
    if (session.activate() === 'resume') {
      navigation.syncRouteTab()
      agent.resume()
    }
  })
  watch(session.view.resolvedDeviceId, (id, previous) => {
    if (!session.isActive() || id === previous) return
    if (id) void session.loadDetail()
    else { session.clearOnEmptyDevice(); navigation.invalidatePendingLeave(); header.resetForDeviceChange(); agent.releaseIfOwned() }
  })
  watch(() => !options.contentOnly, nextEnabled => agent.handleEnabledChange(nextEnabled))
  watch([() => route.query.tab, navigation.orderedOptions, session.view.detailPageLoading], () => navigation.syncRouteTab())
  watch(() => instanceStore.current?.id, () => header.resetForDeviceChange())
  watch(
    () => [
      instanceStore.current?.id,
      instanceStore.current?.name,
      instanceStore.current?.state?.value,
      instanceStore.current?.accessProvider,
      deviceMetadataReferences.referenceProviders.value,
      navigation.agentVisibleTabs.value.map(item => `${item.key}:${item.label}`).join('|'),
    ],
    () => agent.refreshParameters(),
    { flush: 'post' },
  )

  return {
    $t,
    userStore,
    instanceStore,
    slots,
    statusMap,
    TAG_PREVIEW_COUNT,
    permissionStore,
    KnowledgePanels: agent.KnowledgePanels ? markRaw(agent.KnowledgePanels) : undefined,
    _arr: [...EDGE_GATEWAY_ACCESS_PROVIDERS] as string[],
    ...session.view,
    ...navigation.view,
    ...header.view,
  }
}

export type DeviceInstanceDetailState = UnwrapRef<ReturnType<typeof useDeviceInstanceDetail>>
