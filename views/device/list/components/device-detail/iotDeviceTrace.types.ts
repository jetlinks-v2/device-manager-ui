import type { IotDevice, IotDeviceCommandDefinition } from '../../types'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
import type { IotTraceEventItem, IotTraceGroup } from './useIotDeviceTraceLog'
export type Mode = 'read' | 'write' | 'invoke'
export type TraceGroupView = {
  key: string
  traceId: string
  direction: 'uplink' | 'downlink'
  title: string
  preview: string
  hasError: boolean
  lastTime: number
  spanCount: number
  logCount: number
  elapsed: string
  events: IotTraceEventItem[]
  source: IotTraceGroup
}
export type DeviceMessageInfo = {
  messageType: string
  deviceId?: string
  properties?: Record<string, unknown>
  propertyIds?: string[]
  functionId?: string
  inputs?: unknown
  event?: string
}
export type TracePropertyRow = {
  id: string
  name: string
  value: string
}
export type PayloadSectionRow = {
  text: string
  format: 'json' | 'text'
  label: string
}
export type DeviceConnectionInfo = {
  address?: string
  pendingMessages?: number | string
  metrics?: {
    readBytes?: number | string
    writeBytes?: number | string
    connectTime?: number | string
    lastCommTime?: number | string
    pendingMessages?: number | string
    droppedMessages?: number | string
  }
}
export type DeviceSessionInfo = {
  deviceId?: string
  serverId?: string
  address?: string
  connectTime?: number | string
  lastCommTime?: number | string
  transport?: string
  connections?: DeviceConnectionInfo[] | null
}
export type MergedConnectionInfo = DeviceConnectionInfo & {
  serverId?: string
  session: DeviceSessionInfo
}
export interface TraceProps {
  device: IotDevice
  properties: RealtimePropertyRow[]
  commands: IotDeviceCommandDefinition[]
  hideSession?: boolean
}

export interface TraceResponse<T> {
  status?: number
  success?: boolean
  result?: T
}
