/**
 * 本 Hook 持有会话列表、连接选择和刷新定时器。接入页在进入、切设备及上线时触发加载，
 * 显式刷新可抢先发起，静默刷新仅对当前设备防重。切设备、离线或关闭会话时立即失效并清理，
 * 缓存页停用及作用域销毁也由本 Hook 回收定时器，恢复时只加载当前在线设备。
 */
import { computed, getCurrentInstance, onActivated, onDeactivated, onScopeDispose, ref, watch, type Ref } from 'vue'
import i18n from '@jetlinks-web-core/locales'
import { onlyMessage } from '@jetlinks-web/utils'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'

export type IotDeviceConnectionInfo = {
  address?: string
  pendingMessages?: number | string
  metrics?: {
    readBytes?: number | string
    writeBytes?: number | string
    connectTime?: number | string
    lastCommTime?: number | string
    pendingMessages?: number | string
    droppedMessages?: number | string
  }
}

export type IotDeviceSessionInfo = {
  deviceId?: string
  serverId?: string
  address?: string
  connectTime?: number | string
  lastCommTime?: number | string
  transport?: string
  connections?: IotDeviceConnectionInfo[] | null
  id?: string
}

export type IotMergedConnectionInfo = IotDeviceConnectionInfo & {
  serverId?: string
  session: IotDeviceSessionInfo
}

const SESSION_AUTO_REFRESH_INTERVAL_MS = 1000
const $t = i18n.global.t

export function useIotDeviceAccessSessions(
  deviceId: Ref<string | undefined>,
  isOnline: Ref<boolean>,
) {
  const sessions = ref<IotDeviceSessionInfo[]>([])
  const sessionsLoading = ref(false)
  let version = 0
  let requestingDevice: string | undefined
  let disposed = false
  let inactive = false
  const selectedConnectionIndex = ref(0)
  const connectionExpanded = ref(false)
  let sessionAutoRefreshTimer: ReturnType<typeof setTimeout> | null = null
  let lastSessionAutoRefreshAt = 0

  const activeSession = computed<IotDeviceSessionInfo | null>(() => sessions.value[0] ?? null)
  const connectionList = computed<IotMergedConnectionInfo[]>(() => {
    const list: IotMergedConnectionInfo[] = []
    for (const session of sessions.value) {
      if (!Array.isArray(session.connections) || !session.connections.length) continue
      for (const conn of session.connections) {
        list.push({ ...conn, serverId: session.serverId, session })
      }
    }
    return list
  })
  const showConnectionsDropdown = computed(() => connectionList.value.length > 0)
  const currentConnection = computed<IotMergedConnectionInfo | null>(() => {
    const list = connectionList.value
    if (!list.length) return null
    const idx = Math.min(Math.max(0, selectedConnectionIndex.value), list.length - 1)
    return list[idx] || null
  })
  const displaySession = computed(() => currentConnection.value?.session || activeSession.value)
  const displayAddress = computed(() => currentConnection.value?.address || activeSession.value?.address || '')
  const displayPendingMessages = computed<number | string | null>(() => {
    const fromConn = currentConnection.value?.pendingMessages
    if (fromConn !== undefined && fromConn !== null && fromConn !== '') return fromConn
    const fromMetric = currentConnection.value?.metrics?.pendingMessages
    if (fromMetric !== undefined && fromMetric !== null && fromMetric !== '') return fromMetric
    return null
  })
  const displayConnectTime = computed(() => currentConnection.value?.metrics?.connectTime || activeSession.value?.connectTime)
  const displayLastCommTime = computed(() => currentConnection.value?.metrics?.lastCommTime || activeSession.value?.lastCommTime)
  const connectionCountHint = computed(() => {
    if (!sessions.value.length) return ''
    if (connectionList.value.length > 1) return $t('IotDeviceDetail.accessSession.connectionCount', { count: connectionList.value.length })
    if (sessions.value.length > 1) return $t('IotDeviceDetail.accessSession.sessionCount', { count: sessions.value.length })
    return ''
  })

  function selectConnection(idx: number) {
    selectedConnectionIndex.value = idx
  }

  // === 会话边界同时释放刷新锁与节流窗口，新设备无需等待上一台的请求或定时器 ===
  function clearSessions() {
    version++
    requestingDevice = undefined
    sessionsLoading.value = false
    stopSessionAutoRefresh()
    lastSessionAutoRefreshAt = 0
    sessions.value = []
    selectedConnectionIndex.value = 0
    connectionExpanded.value = false
  }

  async function loadSessions(showTip = false, showLoadingMask = true) {
    const id = deviceId.value
    if (disposed || inactive || !id || !isOnline.value) return
    const request = ++version
    const current = () => !disposed && !inactive && request === version && id === deviceId.value && isOnline.value
    const expandedBeforeRefresh = connectionExpanded.value
    requestingDevice = id
    sessionsLoading.value = showLoadingMask
    try {
      const resp = await iotDeviceDetailRealApi.getDeviceSessions(id)
      if (!current()) return
      if (resp?.status === 200) {
        sessions.value = resp.result || []
        selectedConnectionIndex.value = 0
        const totalConnections = sessions.value.reduce((sum, session) => {
          return sum + (Array.isArray(session.connections) ? session.connections.length : 0)
        }, 0)
        connectionExpanded.value = expandedBeforeRefresh && totalConnections > 0
        if (showTip) onlyMessage($t('IotDeviceDetail.accessSession.refreshSuccess'))
      } else {
        clearSessions()
        if (showTip) onlyMessage($t('IotDeviceDetail.accessSession.refreshFailed'), 'error')
      }
    } catch {
      // 自动刷新由事件触发，无调用者接收异常；保留上一次可用数据，只有当前手动刷新提示失败。
      if (current() && showTip) onlyMessage($t('IotDeviceDetail.accessSession.refreshFailed'), 'error')
    } finally {
      if (current()) {
        requestingDevice = undefined
        sessionsLoading.value = false
      }
    }
  }

  function stopSessionAutoRefresh() {
    if (sessionAutoRefreshTimer !== null) {
      clearTimeout(sessionAutoRefreshTimer)
      sessionAutoRefreshTimer = null
    }
  }

  function scheduleSessionAutoRefresh() {
    const id = deviceId.value
    if (disposed || inactive || !isOnline.value || !id) return
    const now = Date.now()
    const remain = SESSION_AUTO_REFRESH_INTERVAL_MS - (now - lastSessionAutoRefreshAt)
    const run = () => {
      if (id !== deviceId.value || requestingDevice === id) return
      lastSessionAutoRefreshAt = Date.now()
      void loadSessions(false, false)
    }
    if (remain <= 0) {
      run()
      return
    }
    if (sessionAutoRefreshTimer === null) {
      sessionAutoRefreshTimer = setTimeout(() => {
        sessionAutoRefreshTimer = null
        run()
      }, remain)
    }
  }

  // 同步作废保证 A → B → A 也无法接受上一次 A 的结果。加载由页签合并同一轮输入变化后触发。
  watch([deviceId, isOnline], clearSessions, { flush: 'sync' })
  if (getCurrentInstance()) {
    onDeactivated(() => {
      inactive = true
      clearSessions()
    })
    onActivated(() => {
      if (!inactive) return
      inactive = false
      void loadSessions()
    })
  }
  onScopeDispose(() => {
    disposed = true
    clearSessions()
  })

  return {
    sessionsLoading,
    connectionExpanded,
    selectedConnectionIndex,
    connectionList,
    showConnectionsDropdown,
    displaySession,
    displayAddress,
    displayPendingMessages,
    displayConnectTime,
    displayLastCommTime,
    connectionCountHint,
    loadSessions,
    selectConnection,
    scheduleSessionAutoRefresh,
    clearSessions,
    stopSessionAutoRefresh,
  }
}
