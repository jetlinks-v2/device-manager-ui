import { computed, onScopeDispose, ref, shallowRef, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import type { useRoute } from 'vue-router'
import { detail as queryDeviceDetail } from '../../../../api/instance'
import { wsClient } from '@jetlinks-web/core'
import { onlyMessage } from '@jetlinks-web/utils'
import {
  claimInstanceStoreOwner,
  getInstanceStoreGeneration,
  getInstanceStoreOwner,
  releaseInstanceStoreOwner,
} from '../../../../store/instance'
import type { useInstanceStore } from '../../../../store/instance'
import type { DeviceInstance } from '../typings'
import {
  DEVICE_INSTANCE_DETAIL_ROUTE_NAME,
  getDeviceStatusText,
  type DeviceDetailTranslateFn,
  type DeviceStatusWsMessage,
} from './deviceInstanceDetailPresentation'

export interface DeviceInstanceDetailOptions {
  deviceId?: string
  contentOnly?: boolean
}

/**
 * Session 独占详情加载、Store 宿主所有权、状态 WS 和 KeepAlive 生命周期。
 * loadDetail、写后回读和手动刷新都以请求代次、Store 代次、设备 ID 和宿主 owner 共同验收。
 * 停用仅作废在途请求并记录暂停时的 Store 快照，恢复发现外部替换或失权就重新首查。
 * 当前 Hook 最先注册作用域清理，因此卸载时先截断共享请求并退订，再由其他领域释放各自资源。
 */
export interface UseDeviceInstanceDetailSessionOptions {
  options: Readonly<DeviceInstanceDetailOptions>
  instanceStore: ReturnType<typeof useInstanceStore>
  route: ReturnType<typeof useRoute>
  t: DeviceDetailTranslateFn
  onChanged?: (deviceId: string) => void
  onBeforeLoadPage?: (deviceId: string) => void
  onPageLoaded?: (deviceId: string) => void
  onRefreshed?: (deviceId: string) => void
  shouldRefreshChild?: () => boolean
}

type SessionCallbacks = Pick<UseDeviceInstanceDetailSessionOptions, 'onChanged' | 'onBeforeLoadPage' | 'onPageLoaded' | 'onRefreshed' | 'shouldRefreshChild'>

type SessionState = {
  options: Readonly<DeviceInstanceDetailOptions>
  instanceStore: ReturnType<typeof useInstanceStore>
  t: DeviceDetailTranslateFn
  callbacks: SessionCallbacks
  resolvedDeviceId: ComputedRef<string>
  detailPageLoading: Ref<boolean>
  detailError: Ref<string>
  isRefresh: Ref<boolean>
  componentRef: Ref<{ handleRefresh?: () => void | Promise<void> } | null>
  statusRef: ShallowRef<{ unsubscribe(): void } | null>
  owner: symbol
  requestVersion: number
  pageLoadVersion: number
  statusSubscriptionGeneration: number
  deviceSessionEpoch: number
  activationEpoch: number
  active: boolean
  disposed: boolean
  loadedDeviceId: string
  pausedStoreGeneration: number
  pausedStoreCurrent: DeviceInstance | undefined
  pendingChangedEpoch: number
  pendingChangedDeviceId: string
  pendingChangedMinVersion: number
  ownsStoreHost: () => boolean
  isActive: () => boolean
  isDisposed: () => boolean
  clearPendingChanged: () => void
  clearStatusSubscription: () => void
  invalidate: () => void
  getReadyDevice: () => DeviceInstance | undefined
  isReadyHost: () => boolean
}

const createSessionState = ({ options, instanceStore, route, t, ...callbacks }: UseDeviceInstanceDetailSessionOptions): SessionState => {
  const resolvedDeviceId = computed(() => {
    if (options.deviceId) return String(options.deviceId)
    const isDeviceDetailRoute = route.matched.some(record => record.name === DEVICE_INSTANCE_DETAIL_ROUTE_NAME)
    return isDeviceDetailRoute ? String(route.params.id || route.params.deviceId || '') : ''
  })
  const state = {
    options,
    instanceStore,
    t,
    callbacks,
    resolvedDeviceId,
    detailPageLoading: ref<boolean>(true),
    detailError: ref<string>(''),
    isRefresh: ref<boolean>(false),
    componentRef: ref<{ handleRefresh?: () => void | Promise<void> } | null>(null),
    statusRef: shallowRef<{ unsubscribe(): void } | null>(null),
    owner: Symbol('device-detail-session'),
    requestVersion: 0,
    pageLoadVersion: 0,
    statusSubscriptionGeneration: 0,
    deviceSessionEpoch: 0,
    activationEpoch: 0,
    active: true,
    disposed: false,
    loadedDeviceId: '',
    pausedStoreGeneration: 0,
    pausedStoreCurrent: undefined as DeviceInstance | undefined,
    pendingChangedEpoch: 0,
    pendingChangedDeviceId: '',
    pendingChangedMinVersion: 0,
  } as SessionState

  state.ownsStoreHost = () => getInstanceStoreOwner(state.instanceStore) === state.owner
  state.isActive = () => state.active && !state.disposed
  state.isDisposed = () => state.disposed
  state.clearPendingChanged = () => {
    state.pendingChangedEpoch = 0
    state.pendingChangedDeviceId = ''
    state.pendingChangedMinVersion = 0
  }
  state.clearStatusSubscription = () => {
    state.statusSubscriptionGeneration += 1
    state.statusRef.value?.unsubscribe()
    state.statusRef.value = null
  }
  state.invalidate = () => {
    state.requestVersion += 1
    state.pageLoadVersion += 1
    state.clearStatusSubscription()
  }
  state.getReadyDevice = () => {
    if (!state.active || state.disposed || state.detailPageLoading.value || state.detailError.value || !state.loadedDeviceId) return undefined
    if (state.loadedDeviceId !== state.resolvedDeviceId.value || !state.ownsStoreHost()) return undefined
    return state.instanceStore.current?.id === state.loadedDeviceId ? state.instanceStore.current : undefined
  }
  state.isReadyHost = () => Boolean(state.getReadyDevice())
  return state
}

const createSessionRequestOperations = (state: SessionState) => {
  const subscribeStatus = (id: string) => {
    if (state.disposed || !state.active || !state.ownsStoreHost()) return
    state.clearStatusSubscription()
    const generation = state.statusSubscriptionGeneration
    state.statusRef.value = wsClient
      .getWebSocket(`instance-editor-info-status-${id}`, '/dashboard/device/status/change/realTime', { deviceId: id })
      .subscribe((message: DeviceStatusWsMessage) => {
        if (state.disposed || !state.active || generation !== state.statusSubscriptionGeneration || id !== state.resolvedDeviceId.value
          || id !== state.instanceStore.current?.id || !state.ownsStoreHost()) return
        const nextType = message.payload?.value?.type || ''
        if (nextType !== state.instanceStore.current?.state?.value) {
          state.instanceStore.setState({ value: nextType, text: getDeviceStatusText(nextType, state.t) })
        }
      })
  }
  const consumePendingChanged = (id: string, version: number) => {
    if (state.pendingChangedEpoch !== state.deviceSessionEpoch || state.pendingChangedDeviceId !== id || version < state.pendingChangedMinVersion) return
    state.clearPendingChanged()
    state.callbacks.onChanged?.(id)
  }
  const refreshDevice = async (id: string): Promise<boolean> => {
    if (!id || state.disposed || !state.active || !state.ownsStoreHost() || id !== state.resolvedDeviceId.value || id !== state.instanceStore.current?.id) return false
    const startCurrent = state.instanceStore.current
    const startGeneration = getInstanceStoreGeneration(state.instanceStore)
    const version = ++state.requestVersion
    const isCurrentRequest = () => state.active && !state.disposed && state.ownsStoreHost() && version === state.requestVersion
      && id === state.resolvedDeviceId.value && startCurrent === state.instanceStore.current
      && startGeneration === getInstanceStoreGeneration(state.instanceStore)
    try {
      const response = await queryDeviceDetail(id)
      if (!isCurrentRequest()) return false
      if (response.status !== 200 || !response.result || String(response.result.id || '') !== id) {
        throw new Error(state.t('DeviceInstanceDataCapability.error.loadFailed'))
      }
      state.instanceStore.setCurrent(response.result)
      state.loadedDeviceId = id
      consumePendingChanged(id, version)
      return true
    } catch (reason) {
      if (!isCurrentRequest()) return false
      throw reason
    }
  }
  const refreshAfterWrite = async (id: string): Promise<void> => {
    if (!state.isReadyHost() || id !== state.resolvedDeviceId.value) return
    state.pendingChangedEpoch = state.deviceSessionEpoch
    state.pendingChangedDeviceId = id
    state.pendingChangedMinVersion = state.requestVersion + 1
    await refreshDevice(id)
  }
  return { subscribeStatus, refreshDevice, refreshAfterWrite }
}

const createSessionPageOperations = (state: SessionState, requests: ReturnType<typeof createSessionRequestOperations>) => {
  const loadDetail = async () => {
    if (state.disposed || !state.active) return
    const id = state.resolvedDeviceId.value
    const version = ++state.pageLoadVersion
    state.deviceSessionEpoch += 1
    state.activationEpoch += 1
    state.clearPendingChanged()
    claimInstanceStoreOwner(state.instanceStore, state.owner)
    const isCurrentPage = () => state.active && !state.disposed && state.ownsStoreHost() && version === state.pageLoadVersion && id === state.resolvedDeviceId.value
    state.detailPageLoading.value = true
    state.detailError.value = ''
    state.clearStatusSubscription()
    state.loadedDeviceId = ''
    state.instanceStore.$reset()
    state.instanceStore.setCurrent({ id } as DeviceInstance)
    state.callbacks.onBeforeLoadPage?.(id)
    try {
      if (!id) throw new Error(state.t('IotGeneralAgent.errors.deviceNotFound', { deviceId: id }))
      if (!await requests.refreshDevice(id) || !isCurrentPage()) return
      requests.subscribeStatus(id)
      state.detailPageLoading.value = false
      state.callbacks.onPageLoaded?.(id)
    } catch (reason) {
      if (isCurrentPage()) state.detailError.value = reason instanceof Error ? reason.message : state.t('DeviceInstanceDataCapability.error.loadFailed')
    } finally {
      if (isCurrentPage()) state.detailPageLoading.value = false
    }
  }
  const handleRefresh = async () => {
    if (state.disposed || !state.active || !state.ownsStoreHost()) return
    const id = state.resolvedDeviceId.value
    if (state.detailPageLoading.value || state.detailError.value) {
      await loadDetail()
      return
    }
    if (!state.isReadyHost() || !await requests.refreshDevice(id)) return
    const version = state.requestVersion
    state.callbacks.onRefreshed?.(id)
    if (state.callbacks.shouldRefreshChild?.()) {
      try {
        await state.componentRef.value?.handleRefresh?.()
      } catch (reason) {
        if (version === state.requestVersion && state.isReadyHost()) throw reason
        return
      }
    }
    if (version === state.requestVersion && state.isReadyHost()) onlyMessage(state.t('Detail.index.957187-28'))
  }
  return { loadDetail, handleRefresh }
}

const createSessionLifecycle = (state: SessionState, loadDetail: () => Promise<void>, subscribeStatus: (id: string) => void) => {
  const clearOnEmptyDevice = () => {
    state.deviceSessionEpoch += 1
    state.activationEpoch += 1
    state.invalidate()
    state.clearPendingChanged()
    state.loadedDeviceId = ''
    if (state.ownsStoreHost()) {
      state.instanceStore.setCurrent({} as DeviceInstance)
      releaseInstanceStoreOwner(state.instanceStore, state.owner)
    }
  }
  const deactivate = () => {
    if (!state.active) return false
    state.active = false
    state.activationEpoch += 1
    state.pausedStoreGeneration = getInstanceStoreGeneration(state.instanceStore)
    state.pausedStoreCurrent = state.instanceStore.current
    state.clearPendingChanged()
    state.invalidate()
    return true
  }
  const activate = (): 'skip' | 'reload' | 'resume' => {
    if (state.active || state.disposed) return 'skip'
    state.active = true
    const id = state.resolvedDeviceId.value
    if (!id) return 'skip'
    if (state.detailPageLoading.value || state.detailError.value || id !== state.loadedDeviceId || id !== state.instanceStore.current?.id
      || !state.ownsStoreHost() || state.pausedStoreGeneration !== getInstanceStoreGeneration(state.instanceStore)
      || state.pausedStoreCurrent !== state.instanceStore.current) {
      void loadDetail()
      return 'reload'
    }
    subscribeStatus(id)
    return 'resume'
  }
  const dispose = () => {
    if (state.disposed) return
    state.disposed = true
    state.active = false
    state.deviceSessionEpoch += 1
    state.activationEpoch += 1
    state.clearPendingChanged()
    state.invalidate()
    if (state.ownsStoreHost()) {
      state.instanceStore.setCurrent({} as DeviceInstance)
      releaseInstanceStoreOwner(state.instanceStore, state.owner)
    }
  }
  return { clearOnEmptyDevice, deactivate, activate, dispose }
}

export function useDeviceInstanceDetailSession(options: UseDeviceInstanceDetailSessionOptions) {
  const state = createSessionState(options)
  const requests = createSessionRequestOperations(state)
  const page = createSessionPageOperations(state, requests)
  const lifecycle = createSessionLifecycle(state, page.loadDetail, requests.subscribeStatus)
  onScopeDispose(lifecycle.dispose)
  return {
    view: { resolvedDeviceId: state.resolvedDeviceId, detailPageLoading: state.detailPageLoading, detailError: state.detailError, isRefresh: state.isRefresh, componentRef: state.componentRef, handleRefresh: page.handleRefresh },
    isActive: state.isActive,
    isDisposed: state.isDisposed,
    ownsStoreHost: state.ownsStoreHost,
    isReadyHost: state.isReadyHost,
    getReadyDevice: state.getReadyDevice,
    getSessionEpoch: () => state.deviceSessionEpoch,
    getActivationEpoch: () => state.activationEpoch,
    loadDetail: page.loadDetail,
    refreshDevice: requests.refreshDevice,
    refreshAfterWrite: requests.refreshAfterWrite,
    invalidate: state.invalidate,
    clearOnEmptyDevice: lifecycle.clearOnEmptyDevice,
    deactivate: lifecycle.deactivate,
    activate: lifecycle.activate,
    dispose: lifecycle.dispose,
  }
}
