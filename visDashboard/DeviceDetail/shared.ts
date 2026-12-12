import type { RealtimePropertyRow } from '../../views/device/list/components/device-detail/iotDeviceDetail.types'

export const kinds = ['ActiveDuration', 'Upstream', 'Downstream', 'Traffic', 'MessageTrend', 'Properties', 'RecentAlarms'] as const
export type DeviceDetailKind = typeof kinds[number]
export type { RealtimePropertyRow }
export interface DeviceDetailInfo { type?: string; componentProps?: Record<string, unknown> }
export interface DeviceDetailConfig {
  title: string
  deviceId: string
  refreshSeconds: number
  pageSize: number
  limit: number
}
export interface SummaryPoint { time?: number; value: number }
export interface SummarySeries { total?: number; peak?: number; buckets: SummaryPoint[] }
export type SummaryRange = '1h' | '24h' | '7d'
/** The exact query window is kept with the response so charts can render missing buckets truthfully. */
export interface SummaryWindow {
  from: number
  to: number
  intervalMs: number
  range?: SummaryRange
}
export interface OverviewSummary {
  activeDuration: SummarySeries
  upstream: SummarySeries
  downstream: SummarySeries
  traffic: SummarySeries & {
    upstreamBytes?: number
    downstreamBytes?: number
    /** Directional buckets are optional because older overview responses only expose total traffic. */
    upstreamBuckets?: SummaryPoint[]
    downstreamBuckets?: SummaryPoint[]
  }
  window?: SummaryWindow
}
export interface RecentAlarmRecord {
  id: string; title: string; time: string; duration: string; level: string; levelValue: number; trigger: string; summary: string
}
/** 当前未恢复告警与最近记录使用同一行语义，但保留各自的数据范围。 */
export interface AlarmOverview {
  current: RecentAlarmRecord[]
  currentTotal?: number
  recent: RecentAlarmRecord[]
}
export const alarmLevelColors: Partial<Record<number, string>> = { 1: 'red', 2: 'orange', 3: 'gold', 4: 'blue', 5: 'cyan' }
export const typeOf = (kind: DeviceDetailKind) => `deviceDetail${kind}`
export const titleKeys: Record<DeviceDetailKind, string> = {
  ActiveDuration: 'IotDeviceDetail.overview.stat.activeDuration',
  Upstream: 'IotDeviceDetail.overview.stat.todayUpstream',
  Downstream: 'IotDeviceDetail.overview.stat.todayDownstream',
  Traffic: 'IotDeviceDetail.overview.stat.todayTraffic',
  MessageTrend: 'IotDeviceDetail.overview.messageTrendTitle',
  Properties: 'IotDeviceDetail.overview.keyPropertySnapshot',
  RecentAlarms: 'IotDeviceDetail.overview.recentAlarms',
}
export const defaultSettings: DeviceDetailConfig = { title: '', deviceId: '', refreshSeconds: 60, pageSize: 6, limit: 4 }

/** 配置归一化防止无效间隔产生高频轮询，0表示只在进入、切换和重试时刷新。 */
export function settingsOf(kind: DeviceDetailKind, info?: DeviceDetailInfo): DeviceDetailConfig {
  const raw = info?.componentProps?.[typeOf(kind)] as Partial<DeviceDetailConfig> | undefined
  const seconds = Number(raw?.refreshSeconds ?? defaultSettings.refreshSeconds)
  return {
    title: typeof raw?.title === 'string' ? raw.title : '',
    deviceId: typeof raw?.deviceId === 'string' ? raw.deviceId.trim() : '',
    refreshSeconds: Number.isFinite(seconds) ? seconds === 0 ? 0 : Math.max(15, Math.min(3600, seconds)) : 60,
    pageSize: Math.max(1, Math.min(12, Math.floor(Number(raw?.pageSize) || 6))),
    limit: Math.max(1, Math.min(20, Math.floor(Number(raw?.limit) || 4))),
  }
}
