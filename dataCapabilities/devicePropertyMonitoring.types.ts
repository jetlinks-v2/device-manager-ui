export type DevicePropertyHistoryAgg = 'RAW' | 'AVG' | 'MAX' | 'MIN' | 'SUM' | 'COUNT'

export type DevicePropertyHistoryInterval = '1m' | '5m' | '15m' | '1h' | '6h' | '1d'

export interface DevicePropertyMeta {
  id: string
  name: string
  unit: string
  dataType: string
  valueType: Record<string, unknown>
  isKeyMetric: boolean
  isNumeric: boolean
}

export interface DevicePropertyContext {
  deviceId: string
  deviceName: string | null
  productId: string | null
  properties: DevicePropertyMeta[]
}

export interface DevicePropertyOptionQuery {
  deviceId?: string
  keyword?: string
}

export interface DevicePropertyRealtimeQuery {
  deviceId: string
  propertyIds?: string[]
}

export interface DevicePropertyRealtimeRow {
  deviceId: string
  deviceName: string | null
  property: string
  propertyName: string
  value: unknown
  numberValue: number | null
  formatValue: string
  unit: string
  timestamp: number | null
}

/** 顶层字段映射首项属性供单值卡片绑定，items 保留完整属性列表供表格/图表绑定。 */
export interface DevicePropertyRealtimeResult {
  deviceId: string
  deviceName: string | null
  property: string | null
  propertyName: string | null
  value: unknown
  numberValue: number | null
  formatValue: string
  unit: string
  timestamp: number | null
  items: DevicePropertyRealtimeRow[]
}

export interface DevicePropertyHistoryQuery {
  deviceId: string
  propertyId: string
  agg: DevicePropertyHistoryAgg
  interval?: DevicePropertyHistoryInterval
  startTime?: number
  endTime?: number
  limit: number
}

export interface DevicePropertyHistoryRow {
  deviceId: string
  deviceName: string | null
  property: string
  propertyName: string
  time: string
  timestamp: number | null
  value: unknown
  numberValue: number | null
  formatValue: string
  unit: string
}
