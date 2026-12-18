export type DiagnosticProvider = 'network' | 'child-device' | 'media' | 'cloud' | 'channel'
export interface DiagnosticProps {
  providerType?: DiagnosticProvider
}
export type DiagnosticEmit = (event: 'percentChange' | 'countChange' | 'stateChange', value?: number | string) => void
import type { VNode } from 'vue'
export interface DiagnosticAddress {
  health?: number
  address?: string
}
export interface DiagnosticProperty {
  property: string
  name?: string
  description?: string
}
export interface DiagnosticProtocolDefinition {
  id?: string
  name?: string
  description?: string
  properties?: DiagnosticProperty[]
}
export interface DiagnosticGatewaySettings extends Record<string, unknown> {
  apiAddress?: string
  apiKey?: string
  validateToken?: string
  aesKey?: string
  appKey?: string
  appSecret?: string
  description?: string
  domain?: string
  sipId?: string
  shareCluster?: boolean
  hostPort?: { host?: string; port?: number; publicHost?: string; publicPort?: number }
  cluster?: { clusterNodeId?: string; host?: string; port?: number; publicHost?: string; publicPort?: number }[]
}
export interface DiagnosticConfiguration extends Record<string, unknown> {
  id?: string
  provider?: string
  description?: string
  configuration?: DiagnosticGatewaySettings
}
export interface DiagnosticGateway extends DiagnosticConfiguration {
  enabled?: boolean
  channelId?: string
  channelInfo?: { addresses?: DiagnosticAddress[] }
}
export interface DiagnosticParent {
  id?: string
  name?: string
  state?: { value?: string; text?: string }
}
export interface ManualInspectionData {
  type?: string
  key: string
  name: string
  desc?: string
  productId?: string
  data?: DiagnosticProtocolDefinition
  configuration?: DiagnosticConfiguration
}
export interface DiagnosticAdviceData {
  list?: VNode[]
  info?: {
    id?: string
    address?: DiagnosticAddress[]
    config?: DiagnosticProtocolDefinition[]
    configValue?: Record<string, unknown>
  }
}
export interface DiagnosticResponse<T> {
  status: number
  success?: boolean
  message?: string
  result: T
}

/** 保留零和布尔否，复杂配置使用完整 JSON 文本。 */
export function diagnosticDisplayValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return String(value)
    }
  }
  return String(value)
}
