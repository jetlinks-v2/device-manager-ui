import dayjs from 'dayjs'
export interface DeviceInstanceTag extends Record<string, unknown> {
  id?: string
  key?: string
  name?: string
  type?: string
  value?: unknown
  formatValue?: unknown
  dataType?: { type?: string; elements?: { text?: string; value?: unknown }[]; trueText?: string; trueValue?: unknown; falseText?: string; falseValue?: unknown }
}

/** 显示后端枚举文案，0 与 false 不被空值回退覆盖。 */
export function tagDisplayValue(tag: DeviceInstanceTag) {
  const type = tag.dataType
  const options = type?.type === 'boolean' ? [{ text: type.trueText, value: type.trueValue }, { text: type.falseText, value: type.falseValue }] : type?.elements
  return options?.find(option => option.value === tag.value)?.text ?? tag.formatValue ?? tag.value
}
export function tagValueOptions(tag: DeviceInstanceTag) {
  const type = tag.dataType
  if (tag.type === 'enum') return (type?.elements || []).map(option => ({ label: option.text, value: option.value }))
  if (tag.type === 'boolean') return [{ label: type?.trueText, value: type?.trueValue }, { label: type?.falseText, value: type?.falseValue }]
  return undefined
}
export function emptyTagValue(value: unknown) { return value === undefined || value === null || value === '' }
export function tagDateValue(value: unknown) {
  return typeof value === 'number' || typeof value === 'string' || dayjs.isDayjs(value) ? dayjs(value) : undefined
}
