export interface ThresholdProperty { id: string; name?: string; valueType?: { type?: string } }
export interface ThresholdForm { propertyId: string; dataType: string; type: string; lower?: number; upper?: number; mode: string }
export interface ThresholdDefinition {
  id?: string
  property?: string
  propertyId?: string
  configuration?: {
    matcher?: { provider?: string; configuration?: { min?: number; max?: number } }
    processors?: { provider: string; configuration?: Record<string, unknown> }[]
  }
}
export interface ThresholdRow extends ThresholdForm { id?: string; propertyName?: string }

/** 阈值接口以处理器组合表达模式，展示模型只在领域边界转换一次。 */
export function normalizeThreshold(item: ThresholdDefinition, properties: Map<string, ThresholdProperty>): ThresholdRow {
  const propertyId = item.property || item.propertyId || item.id || ''
  const matcher = item.configuration?.matcher
  const providers = (item.configuration?.processors || []).map(processor => processor.provider)
  const property = properties.get(propertyId)
  return { ...item, propertyId, propertyName: property?.name || propertyId, dataType: property?.valueType?.type || '',
    type: matcher?.provider || '', lower: matcher?.configuration?.min, upper: matcher?.configuration?.max,
    mode: providers.includes('device-record') && providers.includes('device-alarm') ? 'record-alarm' : providers[0] || '' }
}

/** 文件类型由文件存储处理器接管，数值类型保留上下限和“区间外”语义。 */
export function thresholdPayload(form: ThresholdForm) {
  const file = form.dataType === 'file'
  return { thingType: 'device', provider: 'simple', configuration: {
    matcher: { provider: file ? 'file-matcher' : 'number-range', configuration: file ? {} : { max: form.upper, min: form.lower, not: true } },
    processors: file ? [{ provider: 'file-storage', configuration: {} }] : form.mode === 'record-alarm'
      ? [{ provider: 'device-record', configuration: {} }, { provider: 'device-alarm', configuration: {} }]
      : [{ provider: form.mode, configuration: {} }],
  } }
}

/** 阈值空值与零值保持可区分，文件类型保留既有匹配器标识。 */
export function thresholdRangeText(record: { type: string; lower?: number; upper?: number }) {
  return record.type === 'number-range' ? `${record.lower ?? '-'} ~ ${record.upper ?? '-'}` : record.type === 'file-matcher' ? 'file-matcher' : '-'
}
