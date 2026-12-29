import { normalizeThingModelMetadata, resolveThingModelMetadata } from '@jetlinks-web-core/object-capability/metadata'
import { isKeyMetricProperty } from '@jetlinks-web-core/object-capability/valueDisplay'

export type DeviceThingModelMetadata = Partial<ReturnType<typeof normalizeThingModelMetadata>>
export { normalizeThingModelMetadata as normalizeDeviceThingModelMetadata, isKeyMetricProperty }

/** 重置独立编辑后优先读取产品模型，保留原设备入口。 */
export function resolveEffectiveDeviceThingModel(input: {
  productMetadata?: unknown
  deviceMetadata?: unknown
  independentMetadata?: boolean
}): Required<DeviceThingModelMetadata> {
  return resolveThingModelMetadata(input.deviceMetadata, input.productMetadata, input.independentMetadata === true)
}

function propertyKey(property: Record<string, any>): string | undefined {
  const value = property.id || property.property || property.key || property.name
  return value === undefined || value === null || value === '' ? undefined : String(value)
}

/** 每组保留全部重点属性，并用声明顺序的普通属性补足两个代表项。 */
export function selectOverviewProperties(metadata: unknown): Array<{ property: Record<string, any>; primary: boolean }> {
  const groups = new Map<string, Array<{ property: Record<string, any>; primary: boolean }>>()
  const seen = new Set<string>()
  for (const property of normalizeThingModelMetadata(metadata).properties) {
    const key = propertyKey(property)
    if (!key) continue
    if (seen.has(key)) continue
    seen.add(key)
    const groupId = String(property.expands?.groupId || '__default__')
    const items = groups.get(groupId) || []
    items.push({ property, primary: isKeyMetricProperty(property) })
    groups.set(groupId, items)
  }
  return [...groups.values()]
    .sort((left, right) => Number(right.some(item => item.primary)) - Number(left.some(item => item.primary)))
    .flatMap(items => {
      const primary = items.filter(item => item.primary)
      return [...primary, ...items.filter(item => !item.primary).slice(0, Math.max(0, 2 - primary.length))]
    })
}

/** 概览、快照与实时订阅使用同一个选择结果，不回退到遥测或模板 mock 数据。 */
export function collectOverviewPropertyKeys(metadata: unknown, limit?: number): string[] {
  const keys = selectOverviewProperties(metadata)
    .map(({ property }) => propertyKey(property))
    .filter((key): key is string => !!key)

  return typeof limit === 'number' ? keys.slice(0, limit) : keys
}
