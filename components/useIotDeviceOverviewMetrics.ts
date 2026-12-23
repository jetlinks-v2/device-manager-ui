/**
 * 本会话独占权限范围内的设备摘要、消息与在线率，不使用本地筛选缩小统计口径。
 * 挂载、上下文刷新取全量，同范围共享一次趋势请求，切换范围仅替换目标曲线。
 * 每种资源独立递增代次，整批与局部共用。主会话停用时作废在途读取，项目切换额外清空快照，
 * 恢复按当前范围补载。作用域销毁由本 Hook 封闭所有入口，迟到的成功、失败和 finally 均不再写入。
 */
import { computed, onScopeDispose, ref } from 'vue'
import { countDevice_api } from '../api/device'
import {
  getDeviceSummary_api, queryAllDeviceTrend_api,
  type DeviceGroupSummary, type DeviceGroupTrendPoint, type DeviceGroupTrendRange,
} from '../api/deviceGroup'

const emptySummary = (): DeviceGroupSummary => ({
  deviceCount: 0, total: 0, watch: 0, normal: 0, online: 0, offline: 0, noData: 0, onlineRate: 0,
})

export function useIotDeviceOverviewMetrics() {
  const loading = ref(false)
  const deviceSummary = ref(emptySummary())
  const totalCount = ref(0)
  const disabledCount = ref(0)
  const onlineRateTrend = ref<DeviceGroupTrendPoint[]>([])
  const messageTrend = ref<DeviceGroupTrendPoint[]>([])
  const messageTrendRange = ref<DeviceGroupTrendRange>('24h')
  const onlineRateTrendRange = ref<DeviceGroupTrendRange>('24h')
  let summaryRequestId = 0
  let messageTrendRequestId = 0
  let onlineRateTrendRequestId = 0
  let disposed = false

  function invalidate(clear = false) {
    if (disposed) return
    summaryRequestId++
    messageTrendRequestId++
    onlineRateTrendRequestId++
    loading.value = false
    if (clear) {
      deviceSummary.value = emptySummary()
      totalCount.value = disabledCount.value = 0
      messageTrend.value = []
      onlineRateTrend.value = []
    }
  }

  onScopeDispose(() => {
    disposed = true
  })

  const onlineCount = computed(() => Number(deviceSummary.value.online ?? 0))
  const offlineCount = computed(() => Number(deviceSummary.value.offline ?? 0))
  const onlineRate = computed(() => {
    const rate = Number(deviceSummary.value.onlineRate ?? 0)
    const fallback = totalCount.value ? onlineCount.value / totalCount.value * 100 : 0
    return Math.round((Number.isFinite(rate) && rate > 0 ? rate : fallback) * 10) / 10
  })
  const messageValues = computed(() => messageTrend.value.map(point => Number(point.value ?? 0)))
  const messageTotal = computed(() => messageValues.value.reduce((sum, value) => sum + value, 0))
  const messagePeak = computed(() => Math.max(...messageValues.value, 0))
  const messageAverage = computed(() => messageValues.value.length ? Math.round(messageTotal.value / messageValues.value.length) : 0)

  // loading 仅对应摘要。单项失败保留当前项目上次成功值，首次或跨项目时退回零值。
  async function loadSummary() {
    if (disposed) return
    const current = ++summaryRequestId
    loading.value = true
    try {
      const [total, disabled, summary] = await Promise.allSettled([
        countDevice_api(),
        countDevice_api({ terms: [{ column: 'state', termType: 'eq', value: 'notActive' }] }),
        getDeviceSummary_api(),
      ])
      if (disposed || current !== summaryRequestId) return
      if (total.status === 'fulfilled') totalCount.value = Number(total.value ?? 0)
      if (disabled.status === 'fulfilled') disabledCount.value = Number(disabled.value ?? 0)
      if (summary.status === 'fulfilled') deviceSummary.value = summary.value
    } finally {
      if (!disposed && current === summaryRequestId) loading.value = false
    }
  }

  // 合并请求只共享传输。收到结果时一条曲线可能已切换范围，另一条仍应正常更新。
  async function loadMessageTrend(range: DeviceGroupTrendRange = '24h', includeOnlineRate = false) {
    if (disposed) return
    const message = ++messageTrendRequestId
    const rate = includeOnlineRate ? ++onlineRateTrendRequestId : undefined
    // 范围与展示数据同属本会话。仅切换范围时撤下上次曲线，同口径刷新保留当前快照。
    if (messageTrendRange.value !== range) {
      messageTrendRange.value = range
      messageTrend.value = []
    }
    if (includeOnlineRate && onlineRateTrendRange.value !== range) {
      onlineRateTrendRange.value = range
      onlineRateTrend.value = []
    }
    const rows = await queryAllDeviceTrend_api(range).catch(() => [])
    if (disposed) return
    if (message === messageTrendRequestId) messageTrend.value = rows.find(item => item.key === 'uplink')?.points ?? []
    if (rate === onlineRateTrendRequestId) onlineRateTrend.value = rows.find(item => item.key === 'onlineRate')?.points ?? []
  }

  async function loadOnlineRateTrend(range: DeviceGroupTrendRange = '24h') {
    if (disposed) return
    const current = ++onlineRateTrendRequestId
    if (onlineRateTrendRange.value !== range) {
      onlineRateTrendRange.value = range
      onlineRateTrend.value = []
    }
    const rows = await queryAllDeviceTrend_api(range).catch(() => [])
    if (disposed || current !== onlineRateTrendRequestId) return
    onlineRateTrend.value = rows.find(item => item.key === 'onlineRate')?.points ?? []
  }

  async function load(messageRange: DeviceGroupTrendRange = '24h', onlineRateRange: DeviceGroupTrendRange = messageRange) {
    if (disposed) return
    const shared = messageRange === onlineRateRange
    await Promise.allSettled([
      loadSummary(), loadMessageTrend(messageRange, shared),
      shared ? undefined : loadOnlineRateTrend(onlineRateRange),
    ])
  }

  return {
    loading, totalCount, disabledCount, onlineCount, offlineCount, onlineRate, onlineRateTrend,
    messageTrendRange, onlineRateTrendRange, messageTrend, messageTotal, messagePeak, messageAverage, load, loadMessageTrend, loadOnlineRateTrend, invalidate,
  }
}
