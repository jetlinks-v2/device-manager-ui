/**
 * 详情编排导览。Session、Navigation、Realtime、Actions、Tags、LegacyMetadataBridge 在本层平级创建，
 * 仅经本层传引用和回调，彼此不构造。存量父设备与权限仍各自解析 Provider，扩展页签保留指标探测。
 * Session 验收设备主字段，先发布物模型再开放正文。Realtime 仅更新状态、上报时间及遥测。
 * 导航从路由与宿主选页，实时模块跟随可见键。完整加载与局部回读独立，普通读取不淘汰头部写入。
 * 停用时暂停推送、关闭宿主弹窗，行内组件自行丢弃草稿。仅在失效或有未完管线时补载，嵌入通知合并。
 * ready 结束时补查初始化期间最后一次可见键选择。父设备侦听只接收活跃期发布的设备，恢复时再同步。
 * 身份与成员变化由这里调度，卸载由各领域作废在途结果、注销监听、释放订阅及自有 Store 引用。
 */
import { computed, onActivated, onDeactivated, shallowRef, watch, type UnwrapRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { IotDevice } from '../types'
import { mergeIncomingDeviceRealtime } from './iotDeviceDetailPresentation'
import { useIotDeviceParentLink } from './useIotDeviceParentLink'
import { useDeviceLibrary } from './useDeviceLibrary'
import { useIotDataAccessRefresh } from './useIotDataAccessRefresh'
import { useDeviceDetailTabs } from './useDeviceDetailTabs'
import { useDeviceDetailPermissions } from './useDeviceDetailPermissions'
import { useDeviceListProvider } from './useDeviceListProvider'
import { useIotDeviceDetailSession, type IotDeviceDetailViewProps } from './useIotDeviceDetailSession'
import { useIotDeviceDetailNavigation } from './useIotDeviceDetailNavigation'
import { useIotDeviceDetailRealtime } from './useIotDeviceDetailRealtime'
import { useIotDeviceDetailActions } from './useIotDeviceDetailActions'
import { useIotDeviceDetailTags } from './useIotDeviceDetailTags'
import { useIotDeviceLegacyMetadataBridge } from './useIotDeviceLegacyMetadataBridge'

export type { IotDeviceDetailViewProps } from './useIotDeviceDetailSession'
export { formatDeviceDetailSummary } from './iotDeviceDetailPresentation'

export function useIotDeviceDetailView(props: IotDeviceDetailViewProps = {}, onEmbeddedMetadataChanged?: () => void) {
  const { t: $t } = useI18n()
  const deviceLibrary = useDeviceLibrary()
  // 回调只在 ready 或后续刷新时执行，避免构造过程中读取尚未创建的平级领域。
  const hasCustomContent = (): boolean => !!detailContent.value
  const isActive = (): boolean => realtime.realtimeActive.value
  let realtimeProductKey: string | undefined
  const session = useIotDeviceDetailSession(props, {
    getProductTemplates: () => deviceLibrary.devices.value,
    hasCustomContent, isActive,
    onBeginLoad: () => actions.invalidateActions(),
    syncMetadata: current => legacyMetadata.syncLegacyMetadataDevice(current),
    reconcileDevice(incoming, previous, afterStatusChange) {
      // 恢复核验会先清空正文，产品来源需独立于当前设备引用，避免同名属性沿用旧产品值。
      if (realtimeProductKey !== incoming.productKey) {
        realtime.clearRealtimeSubscriptions()
        realtime.resetRealtimeValues(false, incoming)
        realtimeProductKey = incoming.productKey
      }
      if (afterStatusChange) realtime.clearStatus()
      return mergeIncomingDeviceRealtime(incoming, previous, realtime.values.value, afterStatusChange)
    },
    async onDeviceLoaded(context) {
      if (!device.value) realtime.resetRealtimeValues()
      await realtime.refreshRealtime(context)
    },
  })
  const { deviceId, currentLoad, isCurrentLoad, isCurrentIdentity, isSameAcceptedIdentity, markPendingFullReload, loadAll } = session
  const { projectId, device, productTemplate, isDeviceDisabled } = session.view
  const parentLinkDevice = shallowRef<IotDevice | null>(null)
  const parentDeviceLink = useIotDeviceParentLink(parentLinkDevice)
  const provider = useDeviceListProvider(device)
  const detailContent = computed(() => props.embedded ? undefined : provider.value?.detailContent)
  const extensionTabs = useDeviceDetailTabs(device)
  const canDeviceAction = useDeviceDetailPermissions(device)
  const canInlineEditDeviceMetadata = computed(() => canDeviceAction('update') && !provider.value?.editRoute)
  const deviceUpdatePermission = computed(() => props.embedded?.updatePermission ?? canDeviceAction('update'))
  const { dataInnerTab, ...navigation } = useIotDeviceDetailNavigation(props, extensionTabs)
  const realtime = useIotDeviceDetailRealtime({
    props, device, productTemplate, activeTab: navigation.activeTab, initializing: session.initializing,
    hasCustomContent, currentLoad, isCurrentLoad, isSameAcceptedIdentity,
  })
  watch([device, realtime.realtimeActive], ([current, active]) => {
    if (active) parentLinkDevice.value = current
  })
  const actions = useIotDeviceDetailActions({
    device, isDeviceDisabled, canDeviceAction, getEditRoute: () => provider.value?.editRoute,
    currentLoad, isCurrentLoad, isCurrentIdentity, isActive, isSameAcceptedIdentity, markPendingFullReload,
    reloadAfterStatusChange: session.reloadAfterStatusChange, loadWorkbench: session.loadWorkbench,
    hasWorkbench: () => Boolean(session.view.workbench.value),
    recheckMember() {
      session.invalidateAcceptedIdentity()
      if (isActive()) void loadAll()
    },
  })
  const tags = useIotDeviceDetailTags({
    device, deviceId, projectId, canDeviceAction, isSameAcceptedIdentity,
    refreshAfterSave: () => session.reloadDeviceOnly(true),
    onInactiveTagSaved: markPendingFullReload,
  })
  const legacyMetadata = useIotDeviceLegacyMetadataBridge({
    getDeviceId: () => device.value?.id === deviceId.value ? deviceId.value : undefined,
    isActive,
    isEmbedded: () => !!props.embedded,
    onEmbeddedMetadataChanged,
    onStandaloneRefresh: loadAll,
    onInactiveMetadataChanged: session.invalidateAcceptedIdentity,
  })

  useIotDataAccessRefresh(projectId, () => {
    if (session.isDisposed()) return
    actions.resetOnIdentityChange(true)
    tags.resetForSwitch()
    // 成员变更也要重新验收写权限，已有通道在新设备通过验收前拒收推送。
    session.invalidateAcceptedIdentity()
    if (isActive()) return loadAll()
  })
  onDeactivated(() => {
    realtime.pauseRealtime()
    tags.onDeactivatedCleanup()
  })
  onActivated(() => {
    // KeepAlive 首次挂载亦会激活，不能与 ready 重复请求。
    if (realtime.realtimeActive.value) return
    if (isSameAcceptedIdentity() && !session.hasPendingFullReload()) {
      // 另一缓存实例可能在此期间接管了 Store，重新发布当前定义后才恢复推送。
      legacyMetadata.syncLegacyMetadataDevice(device.value)
      void realtime.resumeRealtime(currentLoad())
    } else {
      if (!props.embedded) session.clearActiveDeviceForReload()
      realtime.realtimeActive.value = true
      void loadAll()
    }
    legacyMetadata.flushPendingEmbeddedNotify()
    tags.onActivatedMeasure()
  })

  // 同一轮宿主可能同时替换设备 ID 和定义，只处理一次；仅定义更新时不重跑独立页管线。
  watch([projectId, deviceId, () => props.embedded?.deviceDetail], async ([project, id], [oldProject, oldId, oldDefinition]) => {
    const switched = project !== oldProject || id !== oldId
    if (switched) {
      actions.resetOnIdentityChange()
      tags.resetForSwitch()
      legacyMetadata.clearPendingEmbeddedNotify()
      realtime.clearRealtimeSubscriptions()
      realtime.resetRealtimeValues(project === oldProject && !isCurrentIdentity(currentLoad()))
      // 按设备键缓存的独立实例停用后仍会观察到其他路由，只失效，不把它改绑到新设备。
      if (isActive() || props.embedded || project !== oldProject) {
        session.clearActiveDeviceForReload(project !== oldProject ? oldDefinition : undefined)
      } else {
        session.invalidateAcceptedIdentity()
        legacyMetadata.syncLegacyMetadataDevice(null)
      }
    } else if (!isActive()) session.invalidateAcceptedIdentity()
    if (!isActive()) return
    if (switched) await loadAll()
    else if (props.embedded) await session.reloadDeviceOnly()
    if (!session.isDisposed() && project === projectId.value && id === deviceId.value) tags.updateTagsOverflow()
  })

  const ready = loadAll().finally(() => {
    if (session.isDisposed()) return
    session.initializing.value = false
    return realtime.syncPendingSelection(currentLoad())
  })
  return {
    ready, $t, deviceUpdatePermission, detailContent, canDeviceAction, canInlineEditDeviceMetadata,
    ...session.view, ...navigation, dataInnerTab, ...parentDeviceLink, ...actions.view, ...tags.view, ...realtime.view,
  }
}

export type IotDeviceDetailViewState = UnwrapRef<ReturnType<typeof useIotDeviceDetailView>>
