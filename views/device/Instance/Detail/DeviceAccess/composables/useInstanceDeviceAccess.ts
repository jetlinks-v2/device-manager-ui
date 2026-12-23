import { computed, onActivated, onDeactivated, onMounted, onScopeDispose, onUnmounted, reactive, ref, watch } from 'vue'
import dayjs from 'dayjs'
import { isCodecSimulatorTransportSupported } from './useCodecSimulator'
import { useDeviceTraceLog } from './useDeviceTraceLog'
import { useTraceReceivedTotal } from './useTraceReceivedTotal'
import { useInstanceStore } from '../../../../../../store/instance'
import {
  disableDebugLog,
  enableDebugLog,
  existsDeviceCodecSimulateSupport,
  existsDeviceDebugLogSupport,
  getDebugLogConfig,
  getDeviceSessions,
  queryDebugLogList,
} from '../../../../../../api/instance'
import { onlyMessage, randomString } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'

/**
 * 传统详情接入会话拥有当前设备的连接展示、实时/历史 TraceLog、调试开关和面板状态，组件只绑定 UI。
 * 进入挂载、设备身份变化或用户显式操作时触发对应请求；accessEpoch 与请求 token 让旧设备、停用态
 * 和卸载后的响应失效，避免会话、调试配置或历史记录写入下一台设备。Hook 自己负责 WebSocket、自动
 * 刷新 timer 和卸载退订，KeepAlive 停用只停止当前会话的写入，恢复时按当前设备重新建立订阅。
 */
export function useInstanceDeviceAccess() {
  const instanceStore = useInstanceStore()
  const { t: $t } = useI18n()

  const deviceId = computed(() => instanceStore.current?.id)

  const realtimeTrace = useDeviceTraceLog(deviceId)
  const historyTrace = useDeviceTraceLog(deviceId)
  const traceMode = ref<'realtime' | 'history'>('realtime')
  const traceGroups = computed(() =>
    traceMode.value === 'history'
      ? historyTrace.traceGroups.value
      : realtimeTrace.traceGroups.value,
  )
  const traceModeOptions = computed(() => [
    { label: $t('InstanceDeviceAccess.debugLog.realtimeMode'), value: 'realtime' },
    { label: $t('InstanceDeviceAccess.debugLog.historyMode'), value: 'history' },
  ])

  /** 累加收到的链路数（去重 key，非当前表格条数） */
  const { traceReceivedTotal, resetTraceReceivedTotal } = useTraceReceivedTotal(
    realtimeTrace.traceGroups,
    deviceId,
  )
  const displayedTraceTotal = computed(() =>
    traceMode.value === 'history'
      ? historyTrace.traceGroups.value.length
      : traceReceivedTotal.value,
  )

  const isSubscribed = ref(true)
  const diagnoseOpen = ref(false)
  const codecSimulatorOpen = ref(false)
  const debugLogSupport = ref(false)
  const codecSimulateSupport = ref(false)
  // Do not expose a simulator that the debug backend cannot construct a packet for.
  const canShowCodecSimulator = computed(() =>
    codecSimulateSupport.value && isCodecSimulatorTransportSupported(instanceStore.current?.transport),
  )
  const debugLogLoading = ref(false)
  const debugHistoryLoading = ref(false)
  const historyPageIndex = ref(0)
  const historyHasMore = ref(true)
  const historySnapshotTime = ref<number | null>(null)
  const debugLogConfig = reactive({
    enabled: false,
    deviceEnabled: false,
  })
  let accessEpoch = 0
  let sessionsRequestToken = 0
  let historyRequestToken = 0
  let debugLogRequestToken = 0
  let suspended = false

  const isCurrentDevice = (id: string, epoch: number) =>
    epoch === accessEpoch && id === deviceId.value

  const invalidateAccessSession = () => {
    accessEpoch += 1
    sessionsRequestToken += 1
    historyRequestToken += 1
    debugLogRequestToken += 1
    sessionsRequesting.value = false
    sessionsLoading.value = false
    debugHistoryLoading.value = false
    debugLogLoading.value = false
  }

  const isOnline = computed(
    () => instanceStore.current?.state?.value === 'online',
  )

  const isOffline = computed(
    () => instanceStore.current?.state?.value === 'offline',
  )

  const innerTab = ref<'access' | 'trace'>(isOnline.value ? 'trace' : 'access')

  /** 与后端 DeviceSessionInfo / DeviceConnectionInfo 对齐 */
  type DeviceConnectionInfo = {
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

  type DeviceSessionInfo = {
    deviceId?: string
    serverId?: string
    address?: string
    connectTime?: number
    lastCommTime?: number
    transport?: string
    connections?: DeviceConnectionInfo[] | null
    id?: string
  }

  type MergedConnectionInfo = DeviceConnectionInfo & {
    serverId?: string
    session: DeviceSessionInfo
  }

  const sessions = ref<DeviceSessionInfo[]>([])
  /** 仅用于界面提示（手动刷新/显式刷新） */
  const sessionsLoading = ref(false)
  /** 实际请求中的状态：用于并发保护 */
  const sessionsRequesting = ref(false)
  /** 当前会话下 connections 多路连接时的选中下标 */
  const selectedConnectionIndex = ref(0)
  const connectionExpanded = ref(false)

  const activeSession = computed<DeviceSessionInfo | null>(() => {
    const list = sessions.value
    if (!list.length) return null
    // 无 connections 时按会话主连接展示；有 connections 时在当前会话内切换。
    return list[0] ?? null
  })

  const connectionList = computed<MergedConnectionInfo[]>(() => {
    const list: MergedConnectionInfo[] = []
    for (const session of sessions.value) {
      if (Array.isArray(session.connections) && session.connections.length) {
        for (const conn of session.connections) {
          list.push({
            ...conn,
            serverId: session.serverId,
            session,
          })
        }
      }
    }
    return list
  })

  const hasConnectionsField = computed(() => connectionList.value.length > 0)

  const showConnectionsDropdown = computed(
    () => hasConnectionsField.value && connectionList.value.length > 0,
  )

  const currentConnection = computed<MergedConnectionInfo | null>(() => {
    if (!hasConnectionsField.value) return null
    const list = connectionList.value
    const idx = Math.min(Math.max(0, selectedConnectionIndex.value), list.length - 1)
    return list[idx] || null
  })

  const selectConnection = (idx: number) => {
    selectedConnectionIndex.value = idx
  }

  /** 有 connections 时按子连接展示地址；否则用会话级 address */
  const displaySession = computed(() => currentConnection.value?.session || activeSession.value)

  const displayAddress = computed(() => {
    const s = activeSession.value
    if (!s) return ''
    if (currentConnection.value) return currentConnection.value.address || s.address || ''
    return s.address || ''
  })

  const displayPendingMessages = computed<number | string | null>(() => {
    if (!currentConnection.value) return null
    const fromConn = currentConnection.value.pendingMessages
    if (fromConn !== undefined && fromConn !== null && fromConn !== '') return fromConn
    const fromMetric = currentConnection.value.metrics?.pendingMessages
    if (fromMetric !== undefined && fromMetric !== null && fromMetric !== '') return fromMetric
    return null
  })

  const displayConnectTime = computed<number | string | undefined>(() => {
    if (currentConnection.value?.metrics?.connectTime) {
      return currentConnection.value.metrics.connectTime
    }
    return activeSession.value?.connectTime
  })

  const displayLastCommTime = computed<number | string | undefined>(() => {
    if (currentConnection.value?.metrics?.lastCommTime) {
      return currentConnection.value.metrics.lastCommTime
    }
    return activeSession.value?.lastCommTime
  })

  const connectionCountHint = computed(() => {
    if (!sessions.value.length) return ''
    if (hasConnectionsField.value) {
      const n = connectionList.value.length
      if (n > 1) return `共 ${n} 个连接`
      return ''
    }
    if (sessions.value.length > 1) {
      return `共 ${sessions.value.length} 个会话`
    }
    return ''
  })

  const formatTime = (time?: string | number) => {
    if (time === undefined || time === null || time === '') return ''
    return dayjs(time).format('YYYY-MM-DD HH:mm:ss')
  }

  const formatBytes = (value?: string | number) => {
    if (value === undefined || value === null || value === '') return '-'
    const num = Number(value)
    if (!Number.isFinite(num) || num < 0) return String(value)
    if (num < 1024) return `${Math.round(num)} B`
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(2)} KB`
    if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`
    return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`
  }

  const loadSessions = async (showTip = false, showLoadingMask = true) => {
    const id = deviceId.value
    const epoch = accessEpoch
    if (!id) return
    // 上一次请求未结束时，直接跳过新的刷新请求
    if (sessionsRequesting.value) return
    const expandedBeforeRefresh = connectionExpanded.value
    const requestToken = ++sessionsRequestToken
    sessionsRequesting.value = true
    if (showLoadingMask) {
      sessionsLoading.value = true
    }
    try {
      const resp: any = await getDeviceSessions(id)
      if (!isCurrentDevice(id, epoch) || requestToken !== sessionsRequestToken) return
      if (resp?.status === 200) {
        sessions.value = resp.result || []
        selectedConnectionIndex.value = 0
        const totalConnections = (sessions.value || []).reduce((sum: number, session: DeviceSessionInfo) => {
          const size = Array.isArray(session.connections) ? session.connections.length : 0
          return sum + size
        }, 0)
        connectionExpanded.value = expandedBeforeRefresh && totalConnections > 0
        if (showTip) {
          onlyMessage('连接信息已刷新')
        }
      } else {
        sessions.value = []
        connectionExpanded.value = false
        if (showTip) {
          onlyMessage('连接信息刷新失败', 'error')
        }
      }
    } catch (error) {
      if (!isCurrentDevice(id, epoch) || requestToken !== sessionsRequestToken) return
      if (showTip) {
        onlyMessage('连接信息刷新失败', 'error')
      }
      throw error
    } finally {
      if (isCurrentDevice(id, epoch) && requestToken === sessionsRequestToken) {
        sessionsRequesting.value = false
        if (showLoadingMask) {
          sessionsLoading.value = false
        }
      }
    }
  }

  const providerType = computed(() => {
    const provider = instanceStore.current?.accessProvider
    if (provider === 'fixed-media' || provider === 'gb28181-2016') {
      return 'media'
    }
    if (provider === 'OneNet' || provider === 'Ctwing') {
      return 'cloud'
    }
    if (provider === 'modbus-tcp' || provider === 'opc-ua') {
      return 'channel'
    }
    if (provider === 'child-device') {
      return 'child-device'
    }
    return 'network'
  })

  const onClearTrace = () => {
    if (traceMode.value === 'history') {
      resetHistoryTrace()
      return
    }
    resetTraceReceivedTotal()
    realtimeTrace.clear()
  }

  const loadDebugLogConfig = async () => {
    const id = deviceId.value
    const epoch = accessEpoch
    if (!id || !debugLogSupport.value) return
    const resp: any = await getDebugLogConfig(id)
    if (!isCurrentDevice(id, epoch)) return
    const result = resp?.result || {}
    debugLogConfig.enabled = !!result.enabled
    debugLogConfig.deviceEnabled = !!result.deviceEnabled
  }

  const loadDeviceDebugSupport = async () => {
    const epoch = accessEpoch
    const [debugLogResp, codecSimulateResp]: any[] = await Promise.all([
      existsDeviceDebugLogSupport(),
      existsDeviceCodecSimulateSupport(),
    ])
    if (epoch !== accessEpoch) return false
    debugLogSupport.value = debugLogResp?.status === 200 && !!debugLogResp.result
    codecSimulateSupport.value = codecSimulateResp?.status === 200 && !!codecSimulateResp.result
    if (!debugLogSupport.value) {
      traceMode.value = 'realtime'
      debugLogConfig.enabled = false
      debugLogConfig.deviceEnabled = false
    }
    if (!codecSimulateSupport.value) {
      codecSimulatorOpen.value = false
    }
    return true
  }

  const toggleDebugLog = async (checked: boolean) => {
    const id = deviceId.value
    const epoch = accessEpoch
    if (!id || !debugLogSupport.value) return
    const requestToken = ++debugLogRequestToken
    debugLogLoading.value = true
    try {
      const resp: any = checked
        ? await enableDebugLog(id)
        : await disableDebugLog(id)
      if (isCurrentDevice(id, epoch) && requestToken === debugLogRequestToken && resp?.status === 200) {
        debugLogConfig.deviceEnabled = checked
        onlyMessage(
          checked
            ? $t('InstanceDeviceAccess.debugLog.enabled')
            : $t('InstanceDeviceAccess.debugLog.disabled'),
        )
      }
    } finally {
      if (isCurrentDevice(id, epoch) && requestToken === debugLogRequestToken) debugLogLoading.value = false
    }
  }

  const resetHistoryTrace = () => {
    historyTrace.clear()
    historyPageIndex.value = 0
    historyHasMore.value = true
    historySnapshotTime.value = null
  }

  const buildHistoryTerms = () => {
    if (!historySnapshotTime.value) return []
    return [
      {
        column: 'startTime',
        termType: 'lte',
        value: historySnapshotTime.value,
      },
    ]
  }

  const appendHistoryRecords = (records: any[]) => {
    ;[...records].reverse().forEach((item: any) => {
      historyTrace.appendTracePayload({
        key: randomString(),
        ...item,
      })
    })
  }

  const loadDebugHistory = async () => {
    const id = deviceId.value
    const epoch = accessEpoch
    const requestToken = ++historyRequestToken
    if (!id || !debugLogSupport.value) return
    if (debugHistoryLoading.value || !historyHasMore.value) return
    if (!historySnapshotTime.value) {
      historySnapshotTime.value = Date.now()
    }
    debugHistoryLoading.value = true
    try {
      const pageIndex = historyPageIndex.value
      const resp: any = await queryDebugLogList(id, {
        pageIndex,
        pageSize: 50,
        terms: buildHistoryTerms(),
        sorts: [
          { name: 'startTime', order: 'desc' },
          { name: 'endTime', order: 'desc' },
        ],
      })
      if (!isCurrentDevice(id, epoch) || requestToken !== historyRequestToken) return
      const result = resp?.result || {}
      const list = result.data || []
      appendHistoryRecords(list)
      const total = Number(result.total)
      historyHasMore.value = Number.isFinite(total)
        ? (pageIndex + 1) * 50 < total
        : list.length >= 50
      historyPageIndex.value = pageIndex + 1
      if (pageIndex === 0) {
        onlyMessage($t('InstanceDeviceAccess.debugLog.historyLoaded'))
      }
    } finally {
      if (isCurrentDevice(id, epoch) && requestToken === historyRequestToken) {
        debugHistoryLoading.value = false
      }
    }
  }

  const handleTraceModeChange = (value: string | number) => {
    if (value === 'history' && !debugLogSupport.value) {
      traceMode.value = 'realtime'
      return
    }
    if (value === 'history' && historyPageIndex.value === 0) {
      loadDebugHistory()
    }
  }

  /** 进入设备接入页即订阅（含接入配置 Tab）；未暂停且有 deviceId 即建立链路 WebSocket，与在线/离线无关 */
  function ensureTraceSubscription() {
    if (!isSubscribed.value) return
    if (!deviceId.value) return
    realtimeTrace.subscribe()
  }

  const onToggleSubscribe = () => {
    if (isSubscribed.value) {
      realtimeTrace.unsubscribe()
      isSubscribed.value = false
    } else {
      isSubscribed.value = true
      ensureTraceSubscription()
    }
  }

  const SESSION_AUTO_REFRESH_INTERVAL_MS = 1000
  let lastSessionAutoRefreshAt = 0
  let sessionAutoRefreshTimer: ReturnType<typeof setTimeout> | null = null

  const scheduleSessionAutoRefresh = () => {
    if (!isOnline.value || !deviceId.value) return
    const now = Date.now()
    const remain = SESSION_AUTO_REFRESH_INTERVAL_MS - (now - lastSessionAutoRefreshAt)

    const run = () => {
      // 上一次请求未结束时，不发新的刷新请求
      if (sessionsRequesting.value) return
      lastSessionAutoRefreshAt = Date.now()
      loadSessions(false, false)
    }

    if (remain <= 0) {
      run()
      return
    }
    if (!sessionAutoRefreshTimer) {
      sessionAutoRefreshTimer = setTimeout(() => {
        sessionAutoRefreshTimer = null
        run()
      }, remain)
    }
  }

  onMounted(() => {
    if (isOnline.value) {
      innerTab.value = 'trace'
      loadSessions()
    }
    loadDeviceDebugSupport().then((ready) => { if (ready) void loadDebugLogConfig() })
    ensureTraceSubscription()
  })

  onDeactivated(() => {
    suspended = true
    invalidateAccessSession()
    if (sessionAutoRefreshTimer) {
      clearTimeout(sessionAutoRefreshTimer)
      sessionAutoRefreshTimer = null
    }
    realtimeTrace.unsubscribe()
  })

  onActivated(() => {
    if (!suspended) return
    suspended = false
    if (isOnline.value) {
      innerTab.value = 'trace'
      void loadSessions()
    }
    void loadDeviceDebugSupport().then((ready) => { if (ready) void loadDebugLogConfig() })
    ensureTraceSubscription()
  })

  watch(
    () => instanceStore.current?.state?.value,
    (val, oldVal) => {
      if (val === oldVal) return
      if (val === 'online') {
        innerTab.value = 'trace'
        loadSessions()
      }
      if (val !== 'online') {
        sessions.value = []
        connectionExpanded.value = false
        if (sessionAutoRefreshTimer) {
          clearTimeout(sessionAutoRefreshTimer)
          sessionAutoRefreshTimer = null
        }
        // 离线不调用 subscribe()：subscribe 内部会先 unsubscribe，易造成断订；链路 Tab 上保持原订阅即可
      }
    },
  )

  watch(
    () => traceGroups.value.map((group) => `${group.key}:${group.version ?? 0}`).join('|'),
    () => {
      if (!traceGroups.value.length) return
      // 通信链路收到数据后，节流刷新 sessions（最大间隔 1 秒）
      scheduleSessionAutoRefresh()
    },
  )

  watch(deviceId, (id, prev) => {
    if (id === prev) return
    invalidateAccessSession()
    realtimeTrace.clear()
    resetHistoryTrace()
    traceMode.value = 'realtime'
    if (!id) {
      sessions.value = []
      connectionExpanded.value = false
      return
    }
    loadDeviceDebugSupport().then((ready) => { if (ready) void loadDebugLogConfig() })
    ensureTraceSubscription()
  })

  onUnmounted(() => {
    invalidateAccessSession()
    if (sessionAutoRefreshTimer) {
      clearTimeout(sessionAutoRefreshTimer)
      sessionAutoRefreshTimer = null
    }
    realtimeTrace.unsubscribe()
  })

  onScopeDispose(() => {
    invalidateAccessSession()
    if (sessionAutoRefreshTimer) {
      clearTimeout(sessionAutoRefreshTimer)
      sessionAutoRefreshTimer = null
    }
    realtimeTrace.unsubscribe()
  })

  return {
    $t, instanceStore, deviceId, traceMode, traceGroups, traceModeOptions,
    displayedTraceTotal, isSubscribed, diagnoseOpen, codecSimulatorOpen, debugLogSupport,
    canShowCodecSimulator, debugLogLoading, debugHistoryLoading, historyHasMore,
    debugLogConfig, isOnline, isOffline, innerTab, sessionsLoading, selectedConnectionIndex,
    connectionExpanded, connectionList, showConnectionsDropdown, selectConnection,
    displaySession, displayAddress, displayPendingMessages, displayConnectTime,
    displayLastCommTime, connectionCountHint, formatTime, formatBytes, loadSessions,
    providerType, onClearTrace, toggleDebugLog, loadDebugHistory, handleTraceModeChange,
    onToggleSubscribe,
  }
}
