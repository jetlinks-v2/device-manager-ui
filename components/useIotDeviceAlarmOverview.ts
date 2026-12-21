/**
 * 本 Hook 持有并写入当前工作台的告警配置、统计、趋势、排行和最新记录。
 * 工作台刷新时整批加载，切换范围或翻页只取对应资源。新请求仅使同一资源的旧响应失效。
 * 缓存停用时保留快照，无轮询或订阅需要恢复。作用域停止或组件卸载时统一作废在途请求。
 */
import { computed, onScopeDispose, ref } from 'vue'
import i18n from '@jetlinks-web-core/locales'

import { queryDefaultAlarmLevels, queryDeviceAlarmPage } from '../views/device/alarm/service'
import { toDeviceAlarmPageRow } from '../views/device/alarm/utils'
import type { AlarmLevelOption, DeviceAlarmRow } from '../views/device/alarm/types'
import type { DashboardTone, IotAlarmRankRow, RealtimeMessage } from './useIotDeviceWorkbench'
import type { DeviceGroupTrendRange } from '../api/deviceGroup'
import {
  formatApiTime,
  queryActiveDeviceAlarmStats,
  queryDeviceAlarmRank,
  queryDeviceAlarmRecordPage,
  queryDeviceAlarmTrend,
  type AlarmRecordPage,
  type AlarmRecordRow,
  type AlarmTrendPoint,
  type ActiveDeviceAlarmStat,
} from '../services/iotDeviceAlarmOverview.service'

const $t = i18n.global.t
export const ALARM_RANK_PAGE_SIZE = 5
export const ALARM_LATEST_PAGE_SIZE = 10
const RANK_QUERY_SIZE = ALARM_RANK_PAGE_SIZE * 3

const defaultLevelOptions = (): AlarmLevelOption[] => [
  { label: $t('DeviceAlarm.level.emergency'), value: 1 },
  { label: $t('DeviceAlarm.level.urgent'), value: 2 },
  { label: $t('DeviceAlarm.level.severity'), value: 3 },
  { label: $t('DeviceAlarm.level.ordinary'), value: 4 },
  { label: $t('DeviceAlarm.level.warn'), value: 5 },
]

export function useIotDeviceAlarmOverview() {
  // === 1. 当前实例的告警状态与请求归属 ===
  const configRows = ref<DeviceAlarmRow[]>([])
  const activeDeviceAlarmStats = ref<ActiveDeviceAlarmStat[]>([])
  const trendRows = ref<AlarmTrendPoint[]>([])
  const rankRows = ref<IotAlarmRankRow[]>([])
  const latestRecordRows = ref<AlarmRecordRow[]>([])
  const latestRecordTotal = ref(0)
  const levelOptions = ref<AlarmLevelOption[]>(defaultLevelOptions())
  const loading = ref(false)
  const trendRange = ref<DeviceGroupTrendRange>('24h')
  const rankRange = ref<DeviceGroupTrendRange>('24h')
  const rankPageIndex = ref(0)
  const latestPageIndex = ref(0)
  let disposed = false
  let overviewRequestId = 0
  let trendRequestId = 0
  let rankRequestId = 0
  let latestPageRequestId = 0
  let pendingLatestPage: number | undefined

  onScopeDispose(() => {
    disposed = true
    overviewRequestId++
    trendRequestId++
    rankRequestId++
    latestPageRequestId++
  })

  const total = computed(() => configRows.value.length)
  const urgentCount = computed(() => configRows.value.filter((row) => row.level <= 2).length)
  const activeRecordCount = computed(() => activeDeviceAlarmStats.value.reduce((sum, item) => sum + item.count, 0))
  const recordTotal = computed(() => activeRecordCount.value)
  const alarmDeviceCount = computed(() => activeDeviceAlarmStats.value.length)

  const topTargets = computed<IotAlarmRankRow[]>(() => rankRows.value)

  const levelRows = computed(() => {
    const max = Math.max(1, total.value)
    return levelOptions.value.map((level) => {
      const value = configRows.value.filter((row) => row.level === level.value).length
      return {
        key: `level-${level.value}`,
        label: level.label,
        value,
        detail: level.value <= 2
          ? $t('IotWorkbench.alarm.levelUrgent')
          : $t('IotWorkbench.alarm.levelNormal'),
        icon: level.value <= 2 ? 'lucide:shield-alert' : 'lucide:bell',
        state: levelState(level.value),
        percent: Math.round((value / max) * 100),
      }
    })
  })

  const pagedTopTargets = computed(() => pageRows(topTargets.value, rankPageIndex.value, ALARM_RANK_PAGE_SIZE))
  const latestRecords = computed<RealtimeMessage[]>(() => latestRecordRows.value.map((row) => toRealtimeMessage(row, levelOptions.value)).filter(message => message !== undefined))
  const pagedLatestRecords = computed(() => latestRecords.value)
  const rankPageTotal = computed(() => Math.max(1, Math.ceil(topTargets.value.length / ALARM_RANK_PAGE_SIZE)))
  const latestPageTotal = computed(() => Math.max(1, Math.ceil(latestRecordTotal.value / ALARM_LATEST_PAGE_SIZE)))
  const recordTrend = computed(() => trendRows.value)

  // === 2. 整批刷新占用全部资源代次，只有整批请求管理 loading ===
  async function load() {
    if (disposed) return
    const currentOverview = ++overviewRequestId
    const currentTrend = ++trendRequestId
    const currentRank = ++rankRequestId
    const currentPage = ++latestPageRequestId
    const trendRangeSnapshot = trendRange.value
    const rankRangeSnapshot = rankRange.value
    pendingLatestPage = undefined
    loading.value = true
    try {
      const [levels, page, activeStats, trendRecords, rankRecords, latestPage] = await Promise.all([
        queryDefaultAlarmLevels().catch(() => []),
        queryDeviceAlarmPage({
          paging: false,
          sorts: [
            { name: 'modifyTime', order: 'desc' },
            { name: 'createTime', order: 'desc' },
          ],
        }),
        queryActiveDeviceAlarmStats(),
        queryDeviceAlarmTrend(trendRangeSnapshot),
        queryDeviceAlarmRank(rankRangeSnapshot, RANK_QUERY_SIZE),
        queryDeviceAlarmRecordPage(0, ALARM_LATEST_PAGE_SIZE),
      ])
      if (disposed || currentOverview !== overviewRequestId) return
      if (levels.length) levelOptions.value = levels
      configRows.value = page.data
        .map(row => toDeviceAlarmPageRow(row))
        .filter((item): item is DeviceAlarmRow => Boolean(item))
      activeDeviceAlarmStats.value = activeStats
      // 等待整批结果时用户可能已经切换范围或翻页，页码也必须随所属资源一起校验。
      if (currentTrend === trendRequestId && trendRange.value === trendRangeSnapshot) {
        trendRows.value = trendRecords
      }
      if (currentRank === rankRequestId && rankRange.value === rankRangeSnapshot) {
        rankPageIndex.value = 0
        rankRows.value = rankRecords
      }
      applyLatestPage(currentPage, latestPage)
    } finally {
      if (!disposed && currentOverview === overviewRequestId) loading.value = false
    }
  }

  // === 3. 局部切换只替换自己的请求，切回相同范围也要按代次区分 ===
  async function updateTrendRange(range: DeviceGroupTrendRange) {
    if (disposed || trendRange.value === range) return
    const current = ++trendRequestId
    trendRange.value = range
    const rows = await queryDeviceAlarmTrend(range)
    if (!disposed && current === trendRequestId && trendRange.value === range) trendRows.value = rows
  }

  async function updateRankRange(range: DeviceGroupTrendRange) {
    if (disposed || rankRange.value === range) return
    const current = ++rankRequestId
    rankRange.value = range
    rankPageIndex.value = 0
    const rows = await queryDeviceAlarmRank(range, RANK_QUERY_SIZE)
    if (!disposed && current === rankRequestId && rankRange.value === range) rankRows.value = rows
  }

  function changeRankPage(direction: number) {
    rankPageIndex.value = nextPageIndex(rankPageIndex.value, rankPageTotal.value, direction)
  }

  // 整批刷新与手动翻页共用同一代次，确保页码、记录和总数来自同一次响应。
  function applyLatestPage(current: number, page: AlarmRecordPage) {
    if (disposed || current !== latestPageRequestId) return
    latestPageIndex.value = page.pageIndex
    latestRecordRows.value = page.data
    latestRecordTotal.value = page.total
  }

  // 连点时从待返回的目标页继续翻，展示页只随成功响应更新。失败后从展示页重试。
  async function changeLatestPage(direction: number) {
    if (disposed) return
    const current = ++latestPageRequestId
    const nextPage = nextPageIndex(pendingLatestPage ?? latestPageIndex.value, latestPageTotal.value, direction)
    pendingLatestPage = nextPage
    try {
      const page = await queryDeviceAlarmRecordPage(nextPage, ALARM_LATEST_PAGE_SIZE)
      applyLatestPage(current, page)
    } finally {
      if (current === latestPageRequestId) pendingLatestPage = undefined
    }
  }

  function levelLabel(level: number) {
    return levelOptions.value.find((item) => item.value === level)?.label ?? String(level)
  }

  return {
    loading,
    rows: configRows,
    configRows,
    summaryRecordRows: activeDeviceAlarmStats,
    trendRows,
    rankRows,
    latestRecordRows,
    latestRecordTotal,
    trendRange,
    rankRange,
    total,
    urgentCount,
    recordTotal,
    alarmDeviceCount,
    activeRecordCount,
    topTargets,
    pagedTopTargets,
    levelRows,
    latestRecords,
    pagedLatestRecords,
    rankPageIndex,
    latestPageIndex,
    rankPageTotal,
    latestPageTotal,
    recordTrend,
    load,
    updateTrendRange,
    updateRankRange,
    changeRankPage,
    changeLatestPage,
    levelLabel,
  }
}

function levelState(level: number) {
  if (level <= 2) return 'urgent'
  if (level === 3) return 'watch'
  return 'ok'
}

function pageRows<T>(rows: T[], pageIndex: number, pageSize: number) {
  return rows.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize)
}

function nextPageIndex(current: number, total: number, direction: number) {
  const next = current + direction
  if (next < 0) return Math.max(0, total - 1)
  if (next >= total) return 0
  return next
}

function toRealtimeMessage(row: AlarmRecordRow, levelOptions: AlarmLevelOption[]): RealtimeMessage | undefined {
  const id = String(row.id ?? row.alarmRecordId ?? row.alarmTime ?? '')
  const deviceId = recordDeviceId(row)
  if (!id || !deviceId) return undefined
  const level = enumValue(row.level ?? row.alarmLevel)
  return {
    id,
    deviceId,
    level,
    levelLabel: levelLabel(row.level ?? row.alarmLevel, levelOptions),
    tone: levelTone(Number(level), enumValue(row.state)),
    deviceName: recordDeviceName(row),
    title: displayText(row.alarmName),
    text: displayText(row.actualDesc || row.triggerDesc),
    trigger: displayText(row.triggerDesc),
    duration: formatAlarmDuration(row),
    time: displayText(row.alarmTime ? formatApiTime(new Date(row.alarmTime)) : row.createTime),
    state: enumValue(row.state),
  }
}

function recordDeviceId(row: AlarmRecordRow) {
  return String(row.targetId ?? row.sourceId ?? row.deviceId ?? '').trim()
}

function recordDeviceName(row: AlarmRecordRow) {
  return displayText(row.sourceName || row.targetName || row.deviceName || recordDeviceId(row))
}

function levelTone(level: number, state: string): DashboardTone {
  if (state === 'normal') return 'ok'
  if (level <= 2) return 'err'
  if (level === 3) return 'warn'
  return 'info'
}

function levelLabel(value: unknown, levelOptions: AlarmLevelOption[]) {
  const level = Number(enumValue(value))
  const option = levelOptions.find((item) => item.value === level)
  return option?.label || enumText(value)
}

function formatAlarmDuration(row: AlarmRecordRow) {
  const start = timeValue(row.alarmTime)
  const end = enumValue(row.state) === 'normal' ? timeValue(row.handleTime) : Date.now()
  if (!start || !end || end < start) return '--'
  const seconds = Math.floor((end - start) / 1000)
  if (seconds < 60) return $t('DeviceAlarm.record.second', { seconds })
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h`
}

function timeValue(value: unknown) {
  if (!value) return 0
  const time = new Date(typeof value === 'number' ? value : String(value)).getTime()
  return Number.isFinite(time) ? time : 0
}

function enumValue(value: unknown) {
  return value && typeof value === 'object' ? String((value as any).value ?? '') : String(value ?? '')
}

function enumText(value: unknown, fallback = '--') {
  if (value && typeof value === 'object') return String((value as any).text ?? (value as any).value ?? fallback)
  return displayText(value || fallback)
}

function displayText(value: unknown) {
  return value === undefined || value === null || value === '' ? '--' : String(value)
}
