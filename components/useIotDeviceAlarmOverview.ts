/**
 * 告警会话独占级别、配置、活跃统计、趋势、排行和最新页。整批刷新取全部，切范围或翻页只更新对应资源。
 * 新整批、项目变化或缓存停用作废所有旧读取，局部操作仅替换同一资源的代次，避免切回相同范围时旧值复活。
 * 主会话负责停用与恢复调度。这里保留同项目快照，跨项目清空数据，卸载由作用域永久关闭读写入口。
 */
import { computed, onScopeDispose, ref } from 'vue'
import i18n from '@jetlinks-web-core/locales'

import { queryDefaultAlarmLevels, queryDeviceAlarmPage } from '../views/device/alarm/service'
import { toDeviceAlarmPageRow } from '../views/device/alarm/utils'
import type { AlarmLevelOption, DeviceAlarmRow } from '../views/device/alarm/types'
import type { DashboardTone, IotAlarmRankRow, RealtimeMessage } from '../utils/iotDeviceWorkbench'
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
  let pendingLatestPage: { index: number; pages: number } | undefined

  function invalidate(clear = false) {
    if (disposed) return
    overviewRequestId++
    trendRequestId++
    rankRequestId++
    latestPageRequestId++
    pendingLatestPage = undefined
    loading.value = false
    if (!clear) return
    configRows.value = []
    activeDeviceAlarmStats.value = []
    levelOptions.value = defaultLevelOptions()
    trendRows.value = []
    rankRows.value = []
    latestRecordRows.value = []
    latestRecordTotal.value = latestPageIndex.value = rankPageIndex.value = 0
  }

  onScopeDispose(() => {
    disposed = true
    pendingLatestPage = undefined
  })

  const total = computed(() => configRows.value.length)
  const recordTotal = computed(() => activeDeviceAlarmStats.value.reduce((sum, item) => sum + item.count, 0))
  const alarmDeviceCount = computed(() => activeDeviceAlarmStats.value.length)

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

  const pagedTopTargets = computed(() => pageRows(rankRows.value, rankPageIndex.value, ALARM_RANK_PAGE_SIZE))
  const pagedLatestRecords = computed(() => latestRecordRows.value
    .map(row => toRealtimeMessage(row, levelOptions.value))
    .filter(message => message !== undefined))
  const rankPageTotal = computed(() => Math.max(1, Math.ceil(rankRows.value.length / ALARM_RANK_PAGE_SIZE)))
  const latestPageTotal = computed(() => Math.max(1, Math.ceil(latestRecordTotal.value / ALARM_LATEST_PAGE_SIZE)))

  // === 2. 资源独立落地，慢配置不挡曲线、排行或最新记录 ===
  async function readTrend(range: DeviceGroupTrendRange) {
    const current = ++trendRequestId
    const rows = await queryDeviceAlarmTrend(range).catch(() => [])
    if (!disposed && current === trendRequestId) trendRows.value = rows
  }

  async function readRank(range: DeviceGroupTrendRange, resetPage: boolean) {
    const current = ++rankRequestId
    const initialPage = rankPageIndex.value
    const rows = await queryDeviceAlarmRank(range, RANK_QUERY_SIZE).catch(() => [])
    if (disposed || current !== rankRequestId) return
    rankRows.value = rows
    // 刷新期间仍可翻本地页。新结果缩短时收敛到有效范围，避免页码超出总页数。
    rankPageIndex.value = resetPage && initialPage === rankPageIndex.value
      ? 0 : Math.min(rankPageIndex.value, rankPageTotal.value - 1)
  }

  // 连点从待请求页累加，展示页只在成功时更新。拒绝透传给调用方以便从已显示页重试。
  async function readLatest(index: number) {
    const current = ++latestPageRequestId
    try {
      let page: AlarmRecordPage = await queryDeviceAlarmRecordPage(index, ALARM_LATEST_PAGE_SIZE)
      if (disposed || current !== latestPageRequestId) return
      // 停用期间总数可能缩小。用同一代次至多补取一次末页，成功前不拆开更新已显示的页码和内容。
      const pages = Math.ceil(page.total / ALARM_LATEST_PAGE_SIZE)
      if (pages > 0 && page.pageIndex >= pages) {
        pendingLatestPage = { index: pages - 1, pages }
        page = await queryDeviceAlarmRecordPage(pages - 1, ALARM_LATEST_PAGE_SIZE)
        if (disposed || current !== latestPageRequestId) return
        if (page.total > 0 && page.pageIndex * ALARM_LATEST_PAGE_SIZE >= page.total) return
      }
      latestPageIndex.value = page.total ? page.pageIndex : 0
      latestRecordRows.value = page.data
      latestRecordTotal.value = page.total
    } finally {
      if (!disposed && current === latestPageRequestId) pendingLatestPage = undefined
    }
  }

  // 摘要和 loading 属于整批，只有仍有效的批次可以结束加载。部分失败保留本项目可用摘要。
  async function load(resume = false) {
    if (disposed) return
    const current = ++overviewRequestId
    pendingLatestPage = undefined
    loading.value = true
    try {
      const [levels, page, stats] = await Promise.allSettled([
        queryDefaultAlarmLevels(),
        queryDeviceAlarmPage({
          paging: false,
          sorts: [{ name: 'modifyTime', order: 'desc' }, { name: 'createTime', order: 'desc' }],
        }),
        queryActiveDeviceAlarmStats(),
        readTrend(trendRange.value),
        readRank(rankRange.value, !resume),
        readLatest(resume ? latestPageIndex.value : 0),
      ])
      if (disposed || current !== overviewRequestId) return
      if (levels.status === 'fulfilled' && levels.value.length) levelOptions.value = levels.value
      if (page.status === 'fulfilled') {
        configRows.value = page.value.data.map(row => toDeviceAlarmPageRow(row))
          .filter((item): item is DeviceAlarmRow => Boolean(item))
      }
      if (stats.status === 'fulfilled') activeDeviceAlarmStats.value = stats.value
    } finally {
      if (!disposed && current === overviewRequestId) loading.value = false
    }
  }

  // === 3. 切换时先撤下旧范围的内容，避免请求期间旧曲线与新标签混用 ===
  async function updateTrendRange(range: DeviceGroupTrendRange) {
    if (disposed || trendRange.value === range) return
    trendRange.value = range
    trendRows.value = []
    await readTrend(range)
  }

  async function updateRankRange(range: DeviceGroupTrendRange) {
    if (disposed || rankRange.value === range) return
    rankRange.value = range
    rankPageIndex.value = 0
    rankRows.value = []
    await readRank(range, true)
  }

  function changeRankPage(direction: number) {
    if (disposed) return
    rankPageIndex.value = nextPageIndex(rankPageIndex.value, rankPageTotal.value, direction)
  }

  async function changeLatestPage(direction: number) {
    if (disposed) return
    const pages = pendingLatestPage?.pages ?? latestPageTotal.value
    const index = nextPageIndex(pendingLatestPage?.index ?? latestPageIndex.value, pages, direction)
    pendingLatestPage = { index, pages }
    await readLatest(index)
  }

  // 原始行、总数和 loading 供分页及乱序契约测试直接观测，工作台只向视图投影分页结果。
  return {
    loading, trendRows, rankRows, latestRecordRows, latestRecordTotal,
    trendRange, rankRange, total, recordTotal, alarmDeviceCount, pagedTopTargets, levelRows,
    pagedLatestRecords, rankPageIndex, latestPageIndex, rankPageTotal, latestPageTotal,
    load, invalidate, updateTrendRange, updateRankRange, changeRankPage, changeLatestPage,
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
  if (value && typeof value === 'object') return 'value' in value ? String(value.value ?? '') : ''
  return String(value ?? '')
}

function enumText(value: unknown, fallback = '--') {
  if (value && typeof value === 'object') {
    const text = 'text' in value ? value.text : undefined
    return String(text ?? ('value' in value ? value.value : undefined) ?? fallback)
  }
  return displayText(value || fallback)
}

function displayText(value: unknown) {
  return value === undefined || value === null || value === '' ? '--' : String(value)
}
