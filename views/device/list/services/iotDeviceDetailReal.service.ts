import i18n from '@jetlinks-web-core/locales'

import { wsClient } from '@jetlinks-web/core'
import { randomString } from '@jetlinks-web/utils'
import { map } from 'rxjs/operators'

export type ThingModelMetadata = {
  properties: any[]
  functions: any[]
  events: any[]
  tags: any[]
}

export type DevicePropertyValue = {
  property: string
  value?: any
  formatValue?: any
  timestamp?: number
  timeString?: string
  [key: string]: any
}

export type { DeviceAccessDetail } from '../../../../types/deviceDetail'

export function parseMetadata(value: unknown): ThingModelMetadata {
  if (!value) return { properties: [], functions: [], events: [], tags: [] }
  if (typeof value === 'object') {
    const metadata = value as Partial<ThingModelMetadata>
    return {
      properties: Array.isArray(metadata.properties) ? metadata.properties : [],
      functions: Array.isArray(metadata.functions) ? metadata.functions : [],
      events: Array.isArray(metadata.events) ? metadata.events : [],
      tags: Array.isArray(metadata.tags) ? metadata.tags : [],
    }
  }
  if (typeof value !== 'string') return { properties: [], functions: [], events: [], tags: [] }
  try {
    return parseMetadata(JSON.parse(value))
  } catch {
    return { properties: [], functions: [], events: [], tags: [] }
  }
}

// 旧消费者继续使用原入口，两个领域共用模块级转换实现。
export { formatApiTime } from '../../../../utils/managementRecords'
import { extractRows as extractManagementRows } from '../../../../utils/managementRecords'

/** 保留历史动态列表类型，新的消费者通过模块 utils 显式传入行类型。 */
export function extractRows(result: any): any[] {
  return extractManagementRows(result)
}

// 既有消费者继续引用同一 API 对象；新请求定义统一归模块 api 目录。
export { iotDeviceDetailRealApi } from '../../../../api/deviceDetail'

/** Returns the authenticated platform path consumed by the shared NDJSON client-tool transport. */
export const buildDevicePropertyNoPagingUrl = (deviceId: string, property: string) => (
  `/device/instance/${encodeURIComponent(deviceId)}/property/${encodeURIComponent(property)}/_query/no-paging`
)

/** Topic 的对象是产品；缺少产品信息时等待详情加载，不能用设备 ID 代替。 */
export function subscribeDeviceProperties(
  deviceId: string,
  productId: string,
  properties: string[],
  onValue: (value: DevicePropertyValue) => void,
) {
  if (!deviceId || !productId || !properties.length) return undefined
  const dashboardObjectId = productId
  const subscription = wsClient
    .getWebSocket(`iot-device-detail-property-${deviceId}-${dashboardObjectId}-${properties.join('-')}`, `/dashboard/device/${dashboardObjectId}/properties/realTime`, {
      deviceId,
      properties,
      history: 1,
    })
    ?.pipe(map((res: any) => res?.payload ?? res))
    .subscribe({
      next(payload: any) {
        try {
          for (const value of normalizePropertyPayload(payload, properties)) {
            try {
              onValue(value)
            } catch (error) {
              console.warn('[iot-ui] 更新设备属性实时值失败', error, value)
            }
          }
        } catch (error) {
          console.warn('[iot-ui] 解析设备属性实时值失败', error, payload)
        }
      },
      error(error: unknown) {
        console.warn('[iot-ui] 设备属性实时值订阅异常', error)
      },
      complete() {
        console.warn('[iot-ui] 设备属性实时值订阅已完成', { deviceId, productId: dashboardObjectId, properties })
      },
    })

  return {
    unsubscribe() {
      subscription?.unsubscribe?.()
    },
  }
}

function normalizePropertyPayload(payload: any, properties: string[]): DevicePropertyValue[] {
  const propertySet = new Map(properties.map((item) => [String(item).toLowerCase(), String(item)]))
  const rowPayload = parsePayload(payload)
  const rows = Array.isArray(rowPayload) ? rowPayload : [rowPayload]
  return rows
    .flatMap((row) => {
      if (Array.isArray(row?.data)) return row.data
      if (Array.isArray(row?.result)) return row.result
      // DevicePropertiesMeasurement sends a single-property envelope whose
      // `property` field must win over any subscribed property named `value`,
      // `timestamp`, or another measurement field.
      if (
        isSinglePropertyEnvelope(row?.data?.value)
        || isSinglePropertyEnvelope(row?.value)
        || isSinglePropertyEnvelope(row?.data)
        || isSinglePropertyEnvelope(row)
      ) return [row]
      const valueMapRows = expandPropertyValueMap(row?.data?.value, propertySet, row)
      if (valueMapRows.length) return valueMapRows
      const valueRows = expandPropertyValueMap(row?.value, propertySet, row)
      if (valueRows.length) return valueRows
      const directRows = expandPropertyValueMap(row, propertySet, row)
      if (directRows.length) return directRows
      return [row]
    })
    .map((row) => {
      const rawValue = row?.data?.value ?? row?.value
      const value = rawValue === undefined ? row : parsePayload(rawValue)
      const property = value?.property || value?.id || value?.key || row?.data?.property || row?.property || row?.id || row?.key
      if (!property) return undefined
      const valueObject = value && typeof value === 'object' ? value : { value }
      return {
        ...row,
        ...row?.data,
        ...valueObject,
        property,
        timestamp: row?.data?.timestamp ?? row?.timestamp ?? valueObject?.timestamp,
        timeString: row?.data?.timeString ?? row?.timeString ?? valueObject?.timeString,
      } as DevicePropertyValue
    })
    .filter((item): item is DevicePropertyValue => Boolean(item))
}

function isSinglePropertyEnvelope(value: any): boolean {
  const parsed = parsePayload(value)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false
  if (typeof parsed.property !== 'string' || !parsed.property.trim()) return false
  return ['value', 'formatValue', 'timestamp', 'state', 'unit'].some(key => Object.hasOwn(parsed, key))
}

function parsePayload(payload: any) {
  if (typeof payload !== 'string') return payload
  try {
    return JSON.parse(payload)
  } catch {
    return payload
  }
}

function expandPropertyValueMap(source: any, propertySet: Map<string, string>, parent: any): DevicePropertyValue[] {
  const valueMap = parsePayload(source)
  if (!valueMap || typeof valueMap !== 'object' || Array.isArray(valueMap)) return []
  return Object.entries(valueMap)
    .filter(([key]) => propertySet.has(key.toLowerCase()))
    .map(([property, value]) => ({
      ...parent,
      property: propertySet.get(property.toLowerCase()) || property,
      value,
      formatValue: value,
      timestamp: parent?.data?.timestamp ?? parent?.timestamp,
      timeString: parent?.data?.timeString ?? parent?.timeString,
    }))
}

export function subscribeDeviceStatus(deviceId: string, onMessage: (value: any) => void) {
  if (!deviceId) return undefined
  return wsClient
    .getWebSocket(`iot-device-detail-status-${deviceId}`, `/dashboard/device/status/change/realTime`, { deviceId })
    ?.pipe(map((res: any) => res?.payload ?? res))
    .subscribe(onMessage)
}

export function subscribeDeviceTrace(deviceId: string, onMessage: (value: any) => void) {
  if (!deviceId) return undefined
  return wsClient
    .getWebSocket(`iot-device-detail-trace-${deviceId}`, `/debug/device/${deviceId}/trace`, {})
    ?.pipe(map((res: any) => res?.payload ?? res))
    .subscribe((payload: any) => onMessage({ key: randomString(), ...payload }))
}
