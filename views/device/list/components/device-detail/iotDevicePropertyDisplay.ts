import i18n from '@jetlinks-web-core/locales'

import type { RealtimePropertyRow } from './iotDeviceDetail.types'

interface DisplayValueUnit {
  value: string
  unit: string
}

export function splitPropertyValueAndUnit(value: unknown, unit?: string): DisplayValueUnit {
  const text = String(value ?? '').trim()
  // 接口缺失标记在展示时翻译，空值不附带单位。
  if (!text || text === '--' || text === i18n.global.t('comm.table.empty-2')) {
    return { value: i18n.global.t('comm.table.empty-2'), unit: '' }
  }

  const normalizedUnit = String(unit ?? '').trim()
  if (!normalizedUnit) return { value: text, unit: '' }

  // 完整数值（含千分位格式）直接使用配置单位，避免后缀匹配回溯时把小数或千分位分隔符误判成单位。
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(text) || /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/u.test(text)) {
    return { value: text, unit: normalizedUnit }
  }

  // 已格式化值若已以目标单位结尾，优先按精确后缀拆开，避免千分位/特殊格式误拆或重复单位。
  if (text.endsWith(normalizedUnit)) {
    const stripped = text.slice(0, text.length - normalizedUnit.length).trim()
    return stripped ? { value: stripped, unit: normalizedUnit } : { value: text, unit: '' }
  }

  // 设备值可能已来自 formatValue，部分协议会把别称单位拼进值里；先拆开再展示，避免重复单位。
  const inlineUnit = text.match(/^([+-]?\d+(?:\.\d+)?)(?:\s*)([^\d\s,].*)$/u)
  if (inlineUnit) {
    return {
      value: inlineUnit[1],
      unit: inlineUnit[2].trim(),
    }
  }

  return { value: text, unit: normalizedUnit }
}

export function getPropertyDisplayValue(item: RealtimePropertyRow) {
  return splitPropertyValueAndUnit(item.value, item.unit).value
}

export function getPropertyDisplayUnit(item: RealtimePropertyRow) {
  const { value, unit } = splitPropertyValueAndUnit(item.value, item.unit)
  if (!unit || value.endsWith(unit)) return ''
  return unit
}

export function formatPropertyValueWithUnit(value: unknown, unit?: string) {
  const display = splitPropertyValueAndUnit(value, unit)
  return display.unit ? `${display.value}${display.unit}` : display.value
}

export function isStructuredPropertyType(valueType?: Record<string, unknown>, dataType?: string) {
  const type = valueType?.type || dataType
  return type === 'object' || type === 'array'
}

export function parseStructuredPropertyValue(value: unknown): Record<string, unknown> | unknown[] | undefined {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') return value as Record<string, unknown>
  if (typeof value !== 'string') return undefined

  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' ? parsed : undefined
  } catch {
    return undefined
  }
}

export function getImageFileSource(value: unknown, valueType?: Record<string, unknown>, dataType?: string) {
  const type = valueType?.type || dataType
  if (type !== 'file' || typeof value !== 'string') return ''

  const source = value.trim()
  if (!source) return ''
  if (/^data:image\//iu.test(source)) return source
  if (/\.(?:apng|avif|bmp|gif|ico|jpe?g|png|svg|webp)(?:[?#]|$)/iu.test(source)) return source

  if (valueType?.bodyType === 'base64' && /^[a-z\d+/]+={0,2}$/iu.test(source)) {
    return `data:image/png;base64,${source}`
  }
  return ''
}

/**
 * 从历史行取原始候选，不拼单位、不转换精度，也不剥离协议扩展字段。
 * 格式值优先，只有 null/undefined 算缺失（全部缺失返回空串），保留 0、false、''。
 * 任一类型声明为对象或数组时跳过不可解析的占位串，仍返回命中的原值；
 * 坏 JSON、普通文本和地理值交给只读组件按原类型展示。
 */
export function selectPropertyHistoryValue(
  row: { value: unknown; raw?: Record<string, unknown> },
  valueType?: Record<string, unknown>,
  dataType?: string,
): unknown {
  const candidates = [row.raw?.formatValue, row.raw?.value, row.value]
  if (isStructuredPropertyType(valueType) || isStructuredPropertyType(undefined, dataType)) {
    const structured = candidates.find(item => parseStructuredPropertyValue(item))
    if (structured !== undefined) return structured
  }
  return candidates.find(item => item !== undefined && item !== null) ?? ''
}
