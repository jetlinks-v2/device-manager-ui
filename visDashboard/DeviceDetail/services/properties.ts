import { iotDeviceDetailRealApi, formatApiTime, subscribeDeviceProperties } from '../../../views/device/list/services/iotDeviceDetailReal.service'
import { resolveEffectiveDeviceThingModel, selectOverviewProperties } from '../../../utils/deviceThingModel'
import { recordOf, resultOf, textOf } from './summary'
import type { RealtimePropertyRow } from '../shared'

export interface PropertySnapshot { productId: string; rows: RealtimePropertyRow[]; totalCount: number }

function definitionUnit(valueType: Record<string, unknown>): string {
  const nested = recordOf(valueType.unit)
  return String(valueType.unitName || valueType.unitText || valueType.unitLabel
    || (typeof valueType.unit === 'string' ? valueType.unit : undefined)
    || nested.name || nested.text || nested.label || nested.symbol || nested.id
    || valueType.name || valueType.text || valueType.label || valueType.symbol || valueType.id || '')
}

function sourceSemanticTypes(property: Record<string, unknown>): string[] | undefined {
  return Array.isArray(property.sourceSemanticTypes)
    ? property.sourceSemanticTypes.filter((item): item is string => typeof item === 'string')
    : undefined
}

/** 独立画布与详情宿主使用同一组内重点/代表项选择。 */
export async function loadProperties(deviceId: string): Promise<PropertySnapshot> {
  const detail = recordOf(resultOf(await iotDeviceDetailRealApi.getDeviceDetail(deviceId)))
  const metadata = resolveEffectiveDeviceThingModel({ productMetadata: detail.productMetadata ?? detail.deriveMetadata,
    deviceMetadata: detail.metadata, independentMetadata: Boolean(detail.independentMetadata) })
  const productId = String(detail.productId || '')
  const totalCount = metadata.properties.length
  const rows: RealtimePropertyRow[] = selectOverviewProperties(metadata).map(({ property: item, primary }): RealtimePropertyRow => {
    const valueType = recordOf(item.valueType), expands = recordOf(item.expands), id = String(item.id || item.property || item.key || item.name || '')
    return { id, identifier: id, name: String(item.name || id), value: '--', unit: definitionUnit(valueType),
      dataType: String(valueType.type || 'string'), valueType, accessMode: 'none', writable: false,
      updatedAt: '--', groupId: String(expands.groupId || '__default__'), groupName: String(expands.groupName || ''),
      description: String(item.description || ''), tone: 'stale', expands, sourceSemanticTypes: sourceSemanticTypes(item), focused: primary }
  }).filter(item => item.id)
  if (!rows.length) return { productId, rows, totalCount }
  const result = resultOf(await iotDeviceDetailRealApi.queryDashboard([{ dashboard: 'device', object: productId || deviceId,
    measurement: 'properties', dimension: 'history', params: { deviceId, history: 1, properties: rows.map(item => item.id) } }]))
  if (!Array.isArray(result)) throw new Error('Invalid property snapshot')
  for (const item of result) {
    const data = recordOf(recordOf(item).data), value = recordOf(data.value)
    mergeProperty(rows, { ...data, ...value })
  }
  return { productId, rows, totalCount }
}
export function mergeProperty(rows: RealtimePropertyRow[], value: Record<string, unknown>) {
  const property = String(value.property || value.id || '')
  const exact = rows.find(item => item.id === property)
  const caseInsensitive = exact ? [] : rows.filter(item => item.id.toLowerCase() === property.toLowerCase())
  const row = exact ?? (caseInsensitive.length === 1 ? caseInsensitive[0] : undefined)
  if (!row) return
  row.hasValue = Object.prototype.hasOwnProperty.call(value, 'value')
  row.rawValue = row.hasValue ? value.value : undefined
  const raw = value.formatValue ?? value.value
  row.value = raw === undefined || raw === null ? '--' : typeof raw === 'object' ? JSON.stringify(raw) : String(raw)
  row.timestamp = typeof value.timestamp === 'number' && Number.isFinite(value.timestamp) ? value.timestamp : undefined
  row.updatedAt = value.timeString ? textOf(value.timeString) : formatApiTime(value.timestamp, '--')
  row.tone = 'normal'
}
export { subscribeDeviceProperties }
