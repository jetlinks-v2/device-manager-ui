/**
 * 工作台只协调项目、可见生命周期和跨域展示，不持有设备列表或待办。
 * setup 先固定当前菜单实例，随后单层创建三个平级会话，子会话之间不互调。
 * - overview 独占真实摘要和两路趋势，alarms 独占真实告警和分页，各自校验资源代次。
 * - layout 独占本地编辑草稿。组合层把数据投影到卡片和图表，健康、连接、区域仍为占位。
 * 挂载与目标/区域操作并发刷新。项目变化清空两域；停用作废在途读取，恢复只补中断的批次。
 * 作用域释放时本层关闭事件入口，子会话各自阻止卸载后的结果回写。
 */
import { computed, onActivated, onDeactivated, onMounted, onScopeDispose, watch } from 'vue'
import { useProjectRouter } from '@jetlinks-web-core/hooks'
import { useMenuStore } from '@jetlinks-web-core/store'
import i18n from '@jetlinks-web-core/locales'
import type { DeviceGroupTrendRange } from '../api/deviceGroup'
import { IOT_MOCK_PROJECT_ID } from '../services/iotDevice.service'
import type { IotDeviceFilters } from '../types'
import type { AreaRow, WorkbenchTranslate } from '../utils/iotDeviceWorkbench'
import {
  activityMetrics, alertTypeRows, connectionMetrics, deviceStatCards, formatStatValue,
  statusDistribution, trendChart, trendIcon, trendRangeLabel,
} from '../utils/iotDeviceWorkbenchMetrics'
import { useIotDeviceAlarmOverview } from './useIotDeviceAlarmOverview'
import { useIotDeviceOverviewMetrics } from './useIotDeviceOverviewMetrics'
import { useIotDeviceWorkbenchLayout } from './useIotDeviceWorkbenchLayout'

// 保留现有 workbench/*.vue 的类型入口，领域会话直接依赖纯契约。
export type * from '../utils/iotDeviceWorkbench'

export function useIotDeviceWorkbench() {
  const { projectId } = useProjectRouter()
  const menu = useMenuStore()
  const t: WorkbenchTranslate = (key, params) => i18n.global.t(key, params ?? {})
  const overview = useIotDeviceOverviewMetrics()
  const alarms = useIotDeviceAlarmOverview()
  const layout = useIotDeviceWorkbenchLayout(t)
  const { messageTrendRange, onlineRateTrendRange } = overview

  // === 1. 项目与缓存边界 ===
  // 仅登记当前待完成的动作，旧回调不能移除新登记。翻页拒绝由领域保留展示页，UI 不泄漏拒绝。
  let active = false
  let resumeNeeded = false
  type Resource = 'overview' | 'alarms' | 'message' | 'online' | 'rank' | 'trend' | 'latest'
  const pending = new Map<Resource, Promise<void>>()
  function track(key: Resource, task: Promise<void>) {
    pending.set(key, task)
    const finish = () => {
      if (pending.get(key) === task) pending.delete(key)
    }
    void task.then(finish, finish)
  }

  function loadWorkbench() {
    if (!active) return
    pending.clear()
    track('overview', overview.load(messageTrendRange.value, onlineRateTrendRange.value))
    track('alarms', alarms.load(resumeNeeded))
    resumeNeeded = false
  }

  watch(projectId, () => {
    overview.invalidate(true)
    alarms.invalidate(true)
    resumeNeeded = true
    if (active) loadWorkbench()
  }, { flush: 'sync' })

  onMounted(() => {
    active = true
    loadWorkbench()
  })
  onDeactivated(() => {
    active = false
    resumeNeeded ||= pending.size > 0
    pending.clear()
    overview.invalidate()
    alarms.invalidate()
  })
  onActivated(() => {
    active = true
    if (resumeNeeded) loadWorkbench()
  })
  onScopeDispose(() => {
    active = false
    pending.clear()
  })

  // === 2. 范围在发起时固定。两个设备趋势的标签和数据同步切换 ===
  function updateMessageTrendRange(range: DeviceGroupTrendRange) {
    if (!active || messageTrendRange.value === range) return
    track('message', overview.loadMessageTrend(range))
  }
  function updateOnlineRateTrendRange(range: DeviceGroupTrendRange) {
    if (!active || onlineRateTrendRange.value === range) return
    track('online', overview.loadOnlineRateTrend(range))
  }
  function goDeviceAlarmRecord(deviceId?: string) {
    if (!active || !deviceId?.trim()) return
    menu.jumpPage('iot-user/device/list', {
      params: { id: encodeURIComponent(deviceId) },
      query: { projectId: projectId.value || IOT_MOCK_PROJECT_ID, tab: 'alarm' },
    })
  }

  // 目标和区域过去只改变 Mock 筛选。保留两个事件签名，不将事件参数传给真实接口。
  const refreshActions: {
    applyMetricTarget(target: Partial<IotDeviceFilters>): void
    focusArea(area: string): void
  } = { applyMetricTarget: loadWorkbench, focusArea: loadWorkbench }

  // === 3. 仅投影视图使用的绑定，原始告警行和加载控制留在领域内 ===
  const counts = computed(() => ({
    total: overview.totalCount.value, online: overview.onlineCount.value,
    offline: overview.offlineCount.value, disabled: overview.disabledCount.value,
  }))
  const message = computed(() => trendChart(overview.messageTrend.value))
  const online = computed(() => trendChart(overview.onlineRateTrend.value, 100))
  const alarm = computed(() => trendChart(alarms.trendRows.value))
  const alarmPanel = {
    alarmTrendRange: alarms.trendRange, alarmRankRange: alarms.rankRange,
    alarmRecordTrendValues: computed(() => alarm.value.values),
    alarmRecordTrendPoints: computed(() => alarm.value.points),
    alertTopDevices: alarms.pagedTopTargets, realtimeMessages: alarms.pagedLatestRecords,
    alertTypeRows: computed(() => alertTypeRows(t, alarms.total.value, alarms.levelRows.value)),
    alarmRankPageIndex: alarms.rankPageIndex, alarmRankPageTotal: alarms.rankPageTotal,
    latestAlarmPageIndex: alarms.latestPageIndex, latestAlarmPageTotal: alarms.latestPageTotal,
    updateAlarmTrendRange(range: DeviceGroupTrendRange) {
      if (active && range !== alarms.trendRange.value) track('trend', alarms.updateTrendRange(range))
    },
    updateAlarmRankRange(range: DeviceGroupTrendRange) {
      if (active && range !== alarms.rankRange.value) track('rank', alarms.updateRankRange(range))
    },
    changeAlarmRankPage(direction: number) {
      if (active) alarms.changeRankPage(direction)
    },
    changeLatestAlarmPage(direction: number) {
      if (active) track('latest', alarms.changeLatestPage(direction))
    },
    goDeviceAlarmRecord,
  }

  return {
    ...layout, ...alarmPanel, ...refreshActions,
    deviceStatCards: computed(() => deviceStatCards(t, {
      ...counts.value, onlineRate: overview.onlineRate.value, onlineTrend: overview.onlineRateTrend.value,
      alarm: alarms.alarmDeviceCount.value, alarmRecords: alarms.recordTotal.value,
      alarmConfig: alarms.total.value, alarmTrend: alarms.trendRows.value,
    })),
    formatStatValue, trendIcon,
    messageTrendRange, onlineRateTrendRange, updateMessageTrendRange, updateOnlineRateTrendRange,
    messageTrendWindowLabel: computed(() => trendRangeLabel(t, messageTrendRange.value, true)),
    onlineRateTrendWindowLabel: computed(() => trendRangeLabel(t, onlineRateTrendRange.value, true)),
    activeTrendValues: computed(() => message.value.values), activeTrendPoints: computed(() => message.value.points),
    onlineRateTrendValues: computed(() => online.value.values), onlineRateTrendPoints: computed(() => online.value.points),
    activityMetrics: computed(() => activityMetrics(t, messageTrendRange.value, {
      messageTotal: overview.messageTotal.value, messagePeak: overview.messagePeak.value,
      messageAverage: overview.messageAverage.value,
    })),
    activeDeviceCount: overview.messageTotal,
    statusDistribution: computed(() => statusDistribution(t, counts.value)),
    areaRows: computed<AreaRow[]>(() => []),
    connectionMetrics: computed(() => connectionMetrics(t)),
  }
}
