import type { DeviceInstance } from './Instance'

/** 详情响应按字段和权限返回，物模型可为 JSON 字符串或已解析结构。 */
export type DeviceDetailData = Omit<Partial<DeviceInstance>, 'metadata' | 'deriveMetadata' | 'productMetadata'> & {
  metadata?: unknown
  deriveMetadata?: unknown
  productMetadata?: unknown
}

export type DeviceAccessDetail = {
  id?: string
  name?: string
  description?: string
  provider?: string
  enabled?: boolean
  protocolId?: string
  transport?: string
  channel?: string
  channelId?: string
  channelInfo?: {
    address?: string
    addresses?: Array<{ address: string; health?: number }>
    [key: string]: unknown
  }
  protocolDetail?: {
    id?: string
    name?: string
    description?: string
    [key: string]: unknown
  }
  transportDetail?: {
    id?: string
    name?: string
    description?: string
    document?: string
    routes?: Array<Record<string, unknown>>
    allConfig?: Array<Record<string, unknown>>
    [key: string]: unknown
  }
  providerDetail?: { description?: string }
  sessionInfo?: { lastPingTime?: number | string }
}
