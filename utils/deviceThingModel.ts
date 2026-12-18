export type DeviceThingModelMetadata = {
  properties?: Array<Record<string, any>>
  functions?: Array<Record<string, any>>
  events?: Array<Record<string, any>>
  tags?: Array<Record<string, any>>
}

const emptyMetadata = (): Required<DeviceThingModelMetadata> => ({
  properties: [],
  functions: [],
  events: [],
  tags: [],
})

/** 将运行时返回的 JSON 字符串或对象规范为原版物模型可使用的结构。 */
export function normalizeDeviceThingModelMetadata(value: unknown): Required<DeviceThingModelMetadata> {
  if (!value) return emptyMetadata()

  let source: any = value
  if (typeof value === 'string') {
    try {
      source = JSON.parse(value)
    } catch {
      return emptyMetadata()
    }
  }

  if (!source || typeof source !== 'object') return emptyMetadata()

  return {
    properties: Array.isArray(source.properties) ? source.properties : [],
    functions: Array.isArray(source.functions) ? source.functions : [],
    events: Array.isArray(source.events) ? source.events : [],
    tags: Array.isArray(source.tags) ? source.tags : [],
  }
}

const hasDefinitions = (metadata: Required<DeviceThingModelMetadata>) => (
  metadata.properties.length > 0
  || metadata.functions.length > 0
  || metadata.events.length > 0
  || metadata.tags.length > 0
)

/**
 * 设备未独立编辑时始终使用产品物模型；独立编辑后才读取设备自身物模型。
 * 重置设备物模型会把 independentMetadata 置回 false，因此会自然回到产品配置。
 */
export function resolveEffectiveDeviceThingModel(input: {
  productMetadata?: unknown
  deviceMetadata?: unknown
  independentMetadata?: boolean
}): Required<DeviceThingModelMetadata> {
  const productMetadata = normalizeDeviceThingModelMetadata(input.productMetadata)
  const deviceMetadata = normalizeDeviceThingModelMetadata(input.deviceMetadata)

  if (input.independentMetadata && hasDefinitions(deviceMetadata)) return deviceMetadata
  if (hasDefinitions(productMetadata)) return productMetadata
  return deviceMetadata
}

/** 新写入只认 expands.isKeyMetric；读取时兼容已存在的等价历史标记。 */
export function isKeyMetricProperty(property: Record<string, any> | undefined | null): boolean {
  const expands = property?.expands ?? property ?? {}
  if (Object.prototype.hasOwnProperty.call(expands.presentation ?? {}, 'primary')) return expands.presentation.primary === true
  return [
    expands.focus,
    expands.focused,
    expands.attention,
    expands.concern,
    expands.keyMetric,
    expands.isKeyMetric,
    expands.showInOverview,
    property?.isKeyMetric,
  ].some((value) => value === true || value === 'true' || value === 1 || value === '1')
}

function propertyKey(property: Record<string, any>): string | undefined {
  const value = property.id || property.property || property.key || property.name
  return value === undefined || value === null || value === '' ? undefined : String(value)
}

/** 每组保留全部重点属性，并用声明顺序的普通属性补足两个代表项。 */
export function selectOverviewProperties(metadata: unknown): Array<{ property: Record<string, any>; primary: boolean }> {
  const groups = new Map<string, Array<{ property: Record<string, any>; primary: boolean }>>()
  const seen = new Set<string>()
  for (const property of normalizeDeviceThingModelMetadata(metadata).properties) {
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
