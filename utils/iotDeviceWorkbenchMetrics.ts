/**
 * 工作台展示组装。输入已解析的当前资源快照，输出普通对象，不持有会话或读取全局语言。
 * 卡片小图使用原始点，面板大图才补空形状。健康分、连接和指令没有数据源，固定为零。
 */
import type { DeviceGroupTrendPoint, DeviceGroupTrendRange } from '../api/deviceGroup'
import type { ActivityMetric, AlertTypeRow, ConnectionMetric, DeviceStatCard, WorkbenchTranslate } from './iotDeviceWorkbench'

interface DeviceCounts {
  total: number
  online: number
  offline: number
  disabled: number
}

interface CardSnapshot extends DeviceCounts {
  onlineRate: number
  onlineTrend: DeviceGroupTrendPoint[]
  alarm: number
  alarmRecords: number
  alarmConfig: number
  alarmTrend: DeviceGroupTrendPoint[]
}

const ZERO_TREND_VALUES = [0, 0, 0, 0, 0, 0, 0]
const statNumberFormatter = new Intl.NumberFormat('zh-CN')

// 空桶不伪造时间。单点固定左端，百分比保留 0–100 的纵域，其余全零序列以 1 为下限。
export function trendChart(rows: DeviceGroupTrendPoint[], minimumMax: 1 | 100 = 1) {
  const values = rows.length ? rows.map(row => Number(row.value ?? 0)) : [...ZERO_TREND_VALUES]
  const max = Math.max(minimumMax, ...values)
  const points = values.map((value, index) => ({
    label: rows[index]?.label ?? '',
    x: values.length <= 1 ? 34 : 34 + (index / (values.length - 1)) * 460,
    y: 28 + (1 - value / max) * 120,
  }))
  return { values, points }
}

export function trendRangeLabel($t: WorkbenchTranslate, range: DeviceGroupTrendRange, short = false) {
  if (range === '30d') return $t(short ? 'IotWorkbench.option.time.30d.short' : 'IotWorkbench.option.time.30d')
  if (range === '7d') return $t(short ? 'IotWorkbench.option.time.7d.short' : 'IotWorkbench.option.time.7d')
  return $t(short ? 'IotWorkbench.option.time.24h.short' : 'IotWorkbench.option.time.24h')
}

export function deviceStatCards($t: WorkbenchTranslate, data: CardSnapshot): DeviceStatCard[] {
  const { total, online, offline, disabled, alarm, alarmRecords, alarmConfig } = data
  return [
    {
      key: 'total',
      title: $t('IotWorkbench.stat.total'),
      value: total,
      unit: $t('IotWorkbench.unit.device'),
      subtitle: $t('IotWorkbench.stat.totalSubtitle', { online, offline, disabled }),
      detail: $t('IotWorkbench.stat.totalDetail', { online, offline, disabled }),
      icon: 'lucide:hard-drive',
      tone: 'default',
      target: { connectionStatus: 'all', businessStatus: 'all', risk: 'all', anomalyKind: 'all' },
      sparkline: [],
      breakdown: [
        { label: $t('IotWorkbench.option.connection.online'), value: online, tone: 'online' },
        { label: $t('IotWorkbench.option.connection.offline'), value: offline, tone: 'offline' },
        { label: $t('IotWorkbench.option.connection.disabled'), value: disabled, tone: 'disabled' },
      ],
    },
    {
      key: 'online',
      title: $t('IotWorkbench.stat.online'),
      value: data.onlineRate,
      unit: '%',
      subtitle: '',
      detail: '',
      icon: 'lucide:wifi',
      tone: 'muted',
      target: { connectionStatus: 'online', businessStatus: 'all', risk: 'all', anomalyKind: 'all' },
      sparkline: data.onlineTrend.map((item) => item.value),
      sparklineDomain: [0, 100],
      trend: { direction: 'flat', value: $t('IotWorkbench.trend.flat'), label: $t('IotWorkbench.stat.realtime'), tone: 'muted' },
    },
    {
      key: 'alarm',
      title: $t('IotWorkbench.stat.alarm'),
      value: alarm,
      unit: $t('IotWorkbench.unit.message'),
      subtitle: $t('IotWorkbench.stat.alarmSubtitle', { total: alarmRecords }),
      detail: alarmRecords ? $t('IotWorkbench.stat.alarmDetail', { total: alarmRecords }) : $t('IotWorkbench.stat.alarmEmpty'),
      icon: 'lucide:bell-ring',
      tone: 'muted',
      target: { connectionStatus: 'all', businessStatus: 'alarm', risk: 'all', anomalyKind: 'all' },
      sparkline: data.alarmTrend.map((item) => item.value),
    },
    {
      key: 'alarm-config',
      title: $t('IotWorkbench.stat.alarmConfig'),
      value: alarmConfig,
      unit: $t('IotWorkbench.unit.message'),
      subtitle: $t('IotWorkbench.stat.alarmConfigSubtitle', { total: alarmConfig }),
      detail: alarmConfig ? $t('IotWorkbench.stat.alarmConfigDetail', { total: alarmConfig }) : $t('IotWorkbench.stat.alarmConfigEmpty'),
      icon: 'lucide:bell-plus',
      tone: 'muted',
      target: { connectionStatus: 'all', businessStatus: 'all', risk: 'all', anomalyKind: 'all' },
      sparkline: [],
    },
    {
      key: 'health-score',
      title: $t('IotWorkbench.stat.healthScore'),
      value: 0,
      unit: '',
      subtitle: $t('IotWorkbench.stat.healthScoreSubtitle'),
      detail: $t('IotWorkbench.stat.healthScoreDetail'),
      icon: 'lucide:badge-check',
      tone: 'muted',
      target: { connectionStatus: 'all', businessStatus: 'all', risk: 'all', anomalyKind: 'all' },
      trend: { direction: 'flat', value: $t('IotWorkbench.trend.flat'), label: $t('IotWorkbench.trend.sevenDayAverage'), tone: 'muted' },
    },
  ]
}

export function activityMetrics(
  $t: WorkbenchTranslate,
  range: DeviceGroupTrendRange,
  { messageTotal, messagePeak, messageAverage }: { messageTotal: number; messagePeak: number; messageAverage: number },
): ActivityMetric[] {
  const rangeLabel = trendRangeLabel($t, range)
  const peakLabel = range === '24h'
    ? $t('IotWorkbench.metric.hourPeak')
    : $t('IotWorkbench.metric.bucketPeak')
  return [
    {
      label: $t('IotWorkbench.metric.messageTotal'),
      value: messageTotal,
      unit: $t('IotWorkbench.unit.message'),
      trend: rangeLabel,
      direction: 'flat',
      tone: messageTotal ? 'info' : 'muted',
    },
    {
      label: $t('IotWorkbench.metric.messagePeak'),
      value: messagePeak,
      unit: $t('IotWorkbench.unit.message'),
      trend: peakLabel,
      direction: 'flat',
      tone: messagePeak ? 'ok' : 'muted',
    },
    {
      label: $t('IotWorkbench.metric.messageAverage'),
      value: messageAverage,
      unit: $t('IotWorkbench.unit.message'),
      trend: $t('IotWorkbench.metric.bucketAverage'),
      direction: 'flat',
      tone: messageAverage ? 'info' : 'muted',
    },
  ]
}

export function statusDistribution($t: WorkbenchTranslate, counts: DeviceCounts) {
  const total = Math.max(counts.total, 1)
  return [
    { label: $t('IotWorkbench.option.connection.online'), value: counts.online, state: 'ok' },
    { label: $t('IotWorkbench.option.connection.offline'), value: counts.offline, state: 'urgent' },
    { label: $t('IotWorkbench.option.connection.disabled'), value: counts.disabled, state: 'muted' },
  ].map((item) => ({ ...item, percent: Math.round((item.value / total) * 100) }))
}

export function alertTypeRows($t: WorkbenchTranslate, total: number, levels: AlertTypeRow[]): AlertTypeRow[] {
  return [
    {
      key: 'config-total',
      label: $t('IotWorkbench.alarm.configTotal'),
      value: total,
      detail: $t('IotWorkbench.alarm.configTotalDetail'),
      icon: 'lucide:settings',
      state: total ? 'info' : 'muted',
      percent: 100,
    },
    ...levels,
  ]
}

export function connectionMetrics($t: WorkbenchTranslate): ConnectionMetric[] {
  return [
    {
      label: $t('IotWorkbench.connection.successRate'),
      value: '0',
      unit: '%',
      detail: $t('IotWorkbench.connection.successDetail', { offline: 0, noData: 0 }),
      tone: 'muted',
      trendTone: 'muted',
      direction: 'flat',
      trend: $t('IotWorkbench.trend.flat'),
      target: { connectionStatus: 'offline' },
    },
    {
      label: $t('IotWorkbench.connection.commandRate'),
      value: '0',
      unit: '%',
      detail: $t('IotWorkbench.connection.commandDetail'),
      tone: 'muted',
      trendTone: 'muted',
      direction: 'flat',
      trend: $t('IotWorkbench.trend.flat'),
      target: { risk: 'watch' },
    },
    {
      label: $t('IotWorkbench.connection.reconnect'),
      value: '0',
      unit: $t('IotWorkbench.unit.device'),
      detail: $t('IotWorkbench.connection.reconnectDetail'),
      tone: 'muted',
      trendTone: 'muted',
      direction: 'flat',
      trend: $t('IotWorkbench.trend.flat'),
      target: { anomalyKind: 'offline-frequent' },
    },
    {
      label: $t('IotWorkbench.connection.latency'),
      value: '0',
      unit: 'ms',
      detail: $t('IotWorkbench.connection.latencyDetail'),
      tone: 'muted',
      trendTone: 'muted',
      direction: 'flat',
      trend: $t('IotWorkbench.trend.flat'),
      target: { risk: 'watch' },
    },
  ]
}

export function formatStatValue(value: number) {
  return statNumberFormatter.format(value)
}

export function trendIcon(direction: 'up' | 'down' | 'flat') {
  if (direction === 'up') return 'RiseOutlined'
  if (direction === 'down') return 'FallOutlined'
  return 'StockOutlined'
}
