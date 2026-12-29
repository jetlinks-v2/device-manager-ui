export interface DevicePage<T> {
  data?: T[]
  total?: number
  pageIndex?: number
  pageSize?: number
}
export interface DevicePageResponse<T> {
  status?: number
  success?: boolean
  result?: DevicePage<T> | T[]
}
export type BackendEnum = string | number | { value?: string | number; text?: string; label?: string }
export interface DeviceLogRecord {
  id?: string
  type?: BackendEnum
  content?: string
  message?: string
  timestamp?: number | string
  createTime?: number | string
}
export interface DeviceAlarmRecord extends Record<string, unknown> {
  id?: string
  alarmConfigId?: string
  alarmTime?: string | number
  handleTime?: string | number
  state?: BackendEnum
}
export interface DeviceThresholdRecord {
  id?: string
  property?: string
  propertyId?: string
  configuration?: {
    matcher?: { provider?: string; configuration?: { min?: number; max?: number } }
    processors?: { provider?: string }[]
  }
}
