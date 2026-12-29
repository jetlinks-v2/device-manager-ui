/**
 * 工作台展示契约与布局配置。只接收翻译函数和显式组件 ID，每次调用独立构造默认值。
 * 所有依赖仅用于类型校验，不读取 Vue、菜单或全局语言环境。
 */
import type { DeviceGroupTrendRange } from '../api/deviceGroup'
import type { IotDeviceFilters } from '../types'

export type WorkbenchTranslate = (key: string, params?: Record<string, unknown>) => string

export type WidgetKind =
  | 'online-trend'
  | 'alarm-trend'
  | 'status-distribution'
  | 'alert-top'
  | 'alert-rank'
  | 'scene-health'
  | 'area-usage'
  | 'command-success'
  | 'message-stream'
  | 'quick-actions'
export type WidgetSize = 'wide' | 'normal' | 'compact'
export type WidgetGroupKey = 'basic' | 'ops' | 'business' | 'realtime'
export type DashboardTone = 'ok' | 'warn' | 'err' | 'info' | 'muted'
export type DashboardViewKey = 'default' | 'ops' | 'realtime'

export interface DashboardWidget {
  id: string
  kind: WidgetKind
  title: string
  size: WidgetSize
  config: {
    source: 'runtime' | 'alarm' | 'scene' | 'telemetry'
    timeRange: string
    refresh: string
    metric: string
    chart: 'line' | 'bar' | 'list' | 'gauge'
  }
}

export type DashboardWidgetPatch = Partial<Pick<DashboardWidget, 'title' | 'size'>> & {
  config?: Partial<DashboardWidget['config']>
}

export interface WidgetTemplate {
  kind: WidgetKind
  title: string
  desc: string
  icon: string
  group: WidgetGroupKey
  groupLabel: string
  size: WidgetSize
  chart: DashboardWidget['config']['chart']
  metric: string
}

export interface DeviceStatCard {
  key: string
  title: string
  value: number
  unit: string
  subtitle: string
  detail: string
  icon: string
  tone: DashboardTone | 'default'
  target: Partial<IotDeviceFilters>
  sparkline?: number[]
  sparklineDomain?: readonly [number, number]
  breakdown?: Array<{
    label: string
    value: number
    tone: 'online' | 'offline' | 'disabled'
  }>
  trend?: {
    direction: 'up' | 'down' | 'flat'
    value: string
    label: string
    tone: DashboardTone
  }
}

export interface ActivityMetric {
  label: string
  value: number
  unit: string
  trend: string
  direction: 'up' | 'down' | 'flat'
  tone: DashboardTone
}

export interface PercentRow {
  label: string
  value: number
  state: string
  percent: number
}

export interface AlertTypeRow extends PercentRow {
  key: string
  detail: string
  icon: string
  target?: Partial<IotDeviceFilters>
}

export interface IotAlarmRankRow {
  id: string
  deviceId: string
  name: string
  count: number
}

export interface AreaRow {
  name: string
  total: number
  onlineRate: number
  alarmDensity: number
  risk: string
  x: number
  y: number
}

export interface RealtimeMessage {
  id: string
  deviceId?: string
  level: string
  levelLabel: string
  tone: DashboardTone
  deviceName: string
  title?: string
  text: string
  trigger?: string
  duration?: string
  time: string
  state?: string
}

export interface ConnectionMetric {
  label: string
  value: string
  unit: string
  detail: string
  tone: DashboardTone
  trendTone: DashboardTone
  direction: 'up' | 'down' | 'flat'
  trend: string
  target: Partial<IotDeviceFilters>
}

export interface PageSettings {
  name: string
  refresh: string
  density: string
  scope: 'personal' | 'team'
}

// 白名单决定两个已启用视图可见的组件。模板存在并不意味着已开放入口。
export function createWorkbenchConfig($t: WorkbenchTranslate) {
  const dashboardViews: Array<{ key: DashboardViewKey; label: string; desc: string }> = [
    { key: 'ops', label: $t('IotWorkbench.view.ops'), desc: $t('IotWorkbench.view.opsDesc') },
    { key: 'realtime', label: $t('IotWorkbench.view.realtime'), desc: $t('IotWorkbench.view.realtimeDesc') },
  ]

  const widgetSourceOptions: Array<{ value: DashboardWidget['config']['source']; label: string }> = [
    { value: 'runtime', label: $t('IotWorkbench.option.source.runtime') },
    { value: 'alarm', label: $t('IotWorkbench.option.source.alarm') },
    { value: 'scene', label: $t('IotWorkbench.option.source.scene') },
    { value: 'telemetry', label: $t('IotWorkbench.option.source.telemetry') },
  ]

  const widgetTimeRangeOptions = [
    { value: $t('IotWorkbench.option.time.24h'), label: $t('IotWorkbench.option.time.24h') },
    { value: $t('IotWorkbench.option.time.today'), label: $t('IotWorkbench.option.time.today') },
    { value: $t('IotWorkbench.option.time.7d'), label: $t('IotWorkbench.option.time.7d') },
    { value: $t('IotWorkbench.option.time.30d'), label: $t('IotWorkbench.option.time.30d') },
  ]

  const trendRangeOptions: Array<{ value: DeviceGroupTrendRange; label: string }> = [
    { value: '24h', label: '24h' },
    { value: '7d', label: '7d' },
    { value: '30d', label: '30d' },
  ]

  const refreshOptions = [
    { value: $t('IotWorkbench.option.refresh.10s'), label: $t('IotWorkbench.option.refresh.10s') },
    { value: $t('IotWorkbench.option.refresh.30s'), label: $t('IotWorkbench.option.refresh.30s') },
    { value: $t('IotWorkbench.option.refresh.1m'), label: $t('IotWorkbench.option.refresh.1m') },
    { value: $t('IotWorkbench.option.refresh.manual'), label: $t('IotWorkbench.option.refresh.manual') },
  ]

  const widgetChartOptions: Array<{ value: DashboardWidget['config']['chart']; label: string }> = [
    { value: 'line', label: $t('IotWorkbench.option.chart.line') },
    { value: 'bar', label: $t('IotWorkbench.option.chart.bar') },
    { value: 'list', label: $t('IotWorkbench.option.chart.list') },
    { value: 'gauge', label: $t('IotWorkbench.option.chart.gauge') },
  ]

  const widgetSizeOptions: Array<{ value: WidgetSize; label: string }> = [
    { value: 'wide', label: $t('IotWorkbench.option.size.wide') },
    { value: 'normal', label: $t('IotWorkbench.option.size.normal') },
    { value: 'compact', label: $t('IotWorkbench.option.size.compact') },
  ]

  const pageDensityOptions = [
    { value: 'comfortable', label: $t('IotWorkbench.option.density.comfortable') },
    { value: 'compact', label: $t('IotWorkbench.option.density.compact') },
  ]

  const pageScopeOptions: Array<{ value: 'personal' | 'team'; label: string }> = [
    { value: 'personal', label: $t('IotWorkbench.option.scope.personal') },
    { value: 'team', label: $t('IotWorkbench.option.scope.team') },
  ]

  const dashboardViewWidgets: Record<DashboardViewKey, WidgetKind[]> = {
    default: ['alarm-trend', 'alert-top', 'alert-rank'],
    ops: ['alarm-trend', 'alert-top', 'alert-rank'],
    realtime: ['command-success'],
  }

  const availableWidgetTemplates: WidgetTemplate[] = [
    { kind: 'online-trend', title: $t('IotWorkbench.widget.onlineTrend'), desc: $t('IotWorkbench.widget.onlineTrendDesc'), icon: 'lucide:activity', group: 'basic', groupLabel: $t('IotWorkbench.widget.group.basic'), size: 'wide', chart: 'line', metric: 'activity' },
    { kind: 'alarm-trend', title: $t('IotWorkbench.widget.alarmTrend'), desc: $t('IotWorkbench.widget.alarmTrendDesc'), icon: 'lucide:chart-line', group: 'ops', groupLabel: $t('IotWorkbench.widget.group.ops'), size: 'wide', chart: 'line', metric: 'alarm-record' },
    { kind: 'status-distribution', title: $t('IotWorkbench.widget.statusDistribution'), desc: $t('IotWorkbench.widget.statusDistributionDesc'), icon: 'lucide:chart-no-axes-column', group: 'basic', groupLabel: $t('IotWorkbench.widget.group.basic'), size: 'normal', chart: 'bar', metric: 'status' },
    { kind: 'alert-top', title: $t('IotWorkbench.widget.messageStream'), desc: $t('IotWorkbench.widget.messageStreamDesc'), icon: 'lucide:radio-receiver', group: 'ops', groupLabel: $t('IotWorkbench.widget.group.ops'), size: 'normal', chart: 'list', metric: 'alarm-stream' },
    { kind: 'alert-rank', title: $t('IotWorkbench.widget.alertTop'), desc: $t('IotWorkbench.widget.alertTopDesc'), icon: 'lucide:triangle-alert', group: 'ops', groupLabel: $t('IotWorkbench.widget.group.ops'), size: 'wide', chart: 'list', metric: 'alarm-count' },
    { kind: 'scene-health', title: $t('IotWorkbench.widget.sceneHealth'), desc: $t('IotWorkbench.widget.sceneHealthDesc'), icon: 'lucide:radar', group: 'ops', groupLabel: $t('IotWorkbench.widget.group.ops'), size: 'normal', chart: 'bar', metric: 'alarm-config' },
    { kind: 'area-usage', title: $t('IotWorkbench.widget.areaUsage'), desc: $t('IotWorkbench.widget.areaUsageDesc'), icon: 'lucide:map', group: 'business', groupLabel: $t('IotWorkbench.widget.group.business'), size: 'wide', chart: 'bar', metric: 'geo' },
    { kind: 'message-stream', title: $t('IotWorkbench.widget.messageStream'), desc: $t('IotWorkbench.widget.messageStreamDesc'), icon: 'lucide:radio-receiver', group: 'realtime', groupLabel: $t('IotWorkbench.widget.group.realtime'), size: 'normal', chart: 'list', metric: 'alarm-stream' },
    { kind: 'command-success', title: $t('IotWorkbench.widget.commandSuccess'), desc: $t('IotWorkbench.widget.commandSuccessDesc'), icon: 'lucide:radio-tower', group: 'realtime', groupLabel: $t('IotWorkbench.widget.group.realtime'), size: 'normal', chart: 'gauge', metric: 'connection' },
  ]

  function widgetTemplate(kind: WidgetKind) {
    return availableWidgetTemplates.find((template) => template.kind === kind) ?? availableWidgetTemplates[0]
  }

  function createWidget(kind: WidgetKind, id: string): DashboardWidget {
    const template = widgetTemplate(kind)
    return {
      id,
      kind,
      title: template.title,
      size: template.size,
      config: {
        source: template.group === 'business' ? 'scene' : template.group === 'ops' ? 'alarm' : 'runtime',
        timeRange: $t('IotWorkbench.option.time.24h'),
        refresh: $t('IotWorkbench.option.refresh.30s'),
        metric: template.metric,
        chart: template.chart,
      },
    }
  }

  return {
    dashboardViews, dashboardViewWidgets, availableWidgetTemplates, widgetTemplate, createWidget,
    trendRangeOptions, widgetSourceOptions, widgetTimeRangeOptions, refreshOptions,
    widgetChartOptions, widgetSizeOptions, pageDensityOptions, pageScopeOptions,
  }
}
