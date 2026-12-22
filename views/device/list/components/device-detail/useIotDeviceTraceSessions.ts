import { computed, onScopeDispose, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { formatApiTime, iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import type { TraceResponse } from './iotDeviceTrace.types'
import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import type { IotDevice } from '../../types'
import type { DeviceSessionInfo, MergedConnectionInfo } from './iotDeviceTrace.types'
/** 会话信息独立于追踪订阅，隐藏、离线和切换对象时取消当前查询会话。 */
export function useIotDeviceTraceSessions(props: { device: IotDevice; hideSession?: boolean; refreshKey: string }) {
  const { t: $t } = useI18n()
  const sessions = ref<DeviceSessionInfo[]>([])
  const selectedConnectionIndex = ref(0)
  const isOnline = computed(() => props.device.status === 'online')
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
  const activeSession = computed<DeviceSessionInfo | null>(() => sessions.value[0] ?? null)
  const currentConnection = computed<MergedConnectionInfo | null>(() => {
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
  const displayConnectTime = computed(
    () => currentConnection.value?.metrics?.connectTime || activeSession.value?.connectTime,
  )
  const displayLastCommTime = computed(
    () => currentConnection.value?.metrics?.lastCommTime || activeSession.value?.lastCommTime,
  )
  const connectionCountHint = computed(() => {
    if (connectionList.value.length > 1)
      return $t('IotDeviceDetail.trace.connectionCount', { count: connectionList.value.length })
    if (sessions.value.length > 1) return $t('IotDeviceDetail.trace.sessionCount', { count: sessions.value.length })
    return ''
  })
  function formatTime(value: unknown) {
    return formatApiTime(value, '-')
  }
  function formatBytes(value?: string | number) {
    if (value === undefined || value === null || value === '') return '-'
    const num = Number(value)
    if (!Number.isFinite(num) || num < 0) return String(value)
    if (num < 1024) return `${Math.round(num)} B`
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(2)} KB`
    if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`
    return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`
  }
  const request = useDeviceRequestSession(() => $t('IotDeviceDetail.trace.connectionRefreshFailed'))
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastRefresh = 0
  function cancelTimer() {
    if (timer) clearTimeout(timer)
    timer = undefined
  }
  async function loadSessions(showTip = false, showLoadingMask = true) {
    if (props.hideSession || !props.device.id || request.loading.value) return
    const id = props.device.id
    await request.run<TraceResponse<DeviceSessionInfo[]>>(
      () => iotDeviceDetailRealApi.getDeviceSessions(id),
      (response) => {
        if (response?.status !== 200 && response?.success !== true)
          throw new Error($t('IotDeviceDetail.trace.connectionRefreshFailed'))
        sessions.value = response.result || []
        selectedConnectionIndex.value = 0
        if (showTip) message.success($t('IotDeviceDetail.trace.connectionRefreshed'))
      },
    )
  }
  function scheduleSessionAutoRefresh() {
    if (props.hideSession || !isOnline.value || !props.device.id) return
    const run = () => {
      timer = undefined
      lastRefresh = Date.now()
      void loadSessions(false, false)
    }
    const remain = 1000 - (Date.now() - lastRefresh)
    if (remain <= 0) run()
    else if (!timer) timer = setTimeout(run, remain)
  }
  watch(
    [() => props.device.id, isOnline, () => props.hideSession],
    () => {
      cancelTimer()
      request.invalidate()
      sessions.value = []
      lastRefresh = 0
      if (isOnline.value) void loadSessions()
    },
    { immediate: true },
  )
  watch(() => props.refreshKey, scheduleSessionAutoRefresh)
  onDeactivated(cancelTimer)
  onScopeDispose(cancelTimer)
  return {
    $t,
    isOnline,
    sessionsLoading: request.loading,
    error: request.error,
    connectionCountHint,
    displaySession,
    displayAddress,
    displayConnectTime,
    displayLastCommTime,
    displayPendingMessages,
    connectionList,
    selectedConnectionIndex,
    loadSessions,
    formatTime,
    formatBytes,
  }
}
