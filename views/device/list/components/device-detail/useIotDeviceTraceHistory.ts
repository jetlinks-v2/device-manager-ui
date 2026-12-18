import { computed, reactive, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import type { TraceResponse } from './iotDeviceTrace.types'
import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import { useIotDeviceTraceLog, type IotTraceEventItem } from './useIotDeviceTraceLog'

/** 以首次查询时间固定历史分页，切换设备时废弃旧页和配置回执。 */
export function useIotDeviceTraceHistory(deviceId: Ref<string | undefined>) {
  const { t } = useI18n()
  const supportRequest = useDeviceRequestSession(() => t('UnifiedDeviceList.loadFailed'))
  const historyRequest = useDeviceRequestSession(() => t('UnifiedDeviceList.loadFailed'))
  const configRequest = useDeviceRequestSession(() => t('UnifiedDeviceList.loadFailed'))
  const traceMode = ref<'realtime' | 'history'>('realtime')
  const debugLogSupport = ref(false)
  const debugLogConfig = reactive({ enabled: false, deviceEnabled: false })
  const historyPageIndex = ref(0)
  const historyHasMore = ref(true)
  const historySnapshotTime = ref<number>()
  const history = useIotDeviceTraceLog(deviceId)
  const traceModeOptions = computed(() => [
    { label: t('InstanceDeviceAccess.debugLog.realtimeMode'), value: 'realtime' },
    { label: t('InstanceDeviceAccess.debugLog.historyMode'), value: 'history' },
  ])
  const error = computed(() => supportRequest.error.value || configRequest.error.value || historyRequest.error.value)

  /** 清空仅影响当前前端快照，后端历史数据保持原样。 */
  function resetHistoryTrace() {
    historyRequest.invalidate()
    history.clear()
    historyPageIndex.value = 0
    historyHasMore.value = true
    historySnapshotTime.value = undefined
  }

  async function loadSupport() {
    const id = deviceId.value
    await supportRequest.run(
      async (signal) => {
        const support = await iotDeviceDetailRealApi.existsDeviceDebugLogSupport()
        if (support?.status !== 200 || !support.result || !id || signal.aborted) return { supported: false }
        const config = await iotDeviceDetailRealApi.getDeviceDebugLogConfig(id)
        return { supported: true, config: config?.result }
      },
      (result) => {
        debugLogSupport.value = result.supported
        debugLogConfig.enabled = Boolean(result.config?.enabled)
        debugLogConfig.deviceEnabled = Boolean(result.config?.deviceEnabled)
      },
    )
  }

  async function toggleDebugLog(enabled: boolean) {
    if (!deviceId.value || !debugLogSupport.value || configRequest.loading.value) return
    const id = deviceId.value
    await configRequest.run<TraceResponse<never>>(
      () =>
        enabled ? iotDeviceDetailRealApi.enableDeviceDebugLog(id) : iotDeviceDetailRealApi.disableDeviceDebugLog(id),
      (response) => {
        if (response?.status !== 200 && response?.success !== true) throw new Error(t('UnifiedDeviceList.loadFailed'))
        debugLogConfig.deviceEnabled = enabled
        message.success(t(enabled ? 'InstanceDeviceAccess.debugLog.enabled' : 'InstanceDeviceAccess.debugLog.disabled'))
      },
    )
  }

  async function loadDebugHistory() {
    const id = deviceId.value
    if (!id || !debugLogSupport.value || historyRequest.loading.value || !historyHasMore.value) return
    historySnapshotTime.value ??= Date.now()
    const pageIndex = historyPageIndex.value
    await historyRequest.run<TraceResponse<{ data?: IotTraceEventItem[]; total?: number }>>(
      () =>
        iotDeviceDetailRealApi.queryDeviceDebugLogs(id, {
          pageIndex,
          pageSize: 50,
          terms: [{ column: 'startTime', termType: 'lte', value: historySnapshotTime.value }],
          sorts: [
            { name: 'startTime', order: 'desc' },
            { name: 'endTime', order: 'desc' },
          ],
        }),
      (response) => {
        if (response?.status !== 200 && response?.success !== true) throw new Error(t('UnifiedDeviceList.loadFailed'))
        const result = response.result
        const records: IotTraceEventItem[] = Array.isArray(result?.data) ? result.data : []
        // 复制数组再反转，服务端缓存对象不被展示转换修改。
        records.slice().reverse().forEach(history.appendTracePayload)
        const total = Number(result?.total)
        historyHasMore.value = Number.isFinite(total) ? (pageIndex + 1) * 50 < total : records.length >= 50
        historyPageIndex.value = pageIndex + 1
      },
    )
  }

  watch(
    deviceId,
    () => {
      resetHistoryTrace()
      configRequest.invalidate()
      debugLogSupport.value = false
      debugLogConfig.enabled = false
      debugLogConfig.deviceEnabled = false
      traceMode.value = 'realtime'
      void loadSupport()
    },
    { immediate: true },
  )
  watch(traceMode, (value) => {
    if (value === 'history' && historyPageIndex.value === 0) void loadDebugHistory()
  })
  return {
    traceMode,
    traceModeOptions,
    debugLogSupport,
    debugLogConfig,
    historyHasMore,
    error,
    debugLogLoading: configRequest.loading,
    debugHistoryLoading: historyRequest.loading,
    historyTraceGroups: history.traceGroups,
    resetHistoryTrace,
    toggleDebugLog,
    loadDebugHistory,
  }
}
