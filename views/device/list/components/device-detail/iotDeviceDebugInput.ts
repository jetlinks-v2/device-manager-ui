export type DeviceDebugValue = string | number | boolean | Record<string, unknown> | unknown[] | undefined
export interface DeviceDebugOption {
  label: string
  value: string | number | boolean
}

/** 表单控件只接受其对应的值类型，复杂值在文本控件中保留完整 JSON。 */
export function textInputValue(value: DeviceDebugValue) {
  return value && typeof value === 'object' ? JSON.stringify(value) : value === undefined ? undefined : String(value)
}
export function numericInputValue(value: DeviceDebugValue) {
  return typeof value === 'number' || typeof value === 'string' ? value : undefined
}
export function booleanInputValue(value: DeviceDebugValue) {
  return value === true
}
export function selectInputValue(value: DeviceDebugValue) {
  return typeof value === 'boolean'
    ? String(value)
    : typeof value === 'number' || typeof value === 'string'
      ? value
      : undefined
}
export function selectInputOptions(options?: DeviceDebugOption[]) {
  return options?.map((option) => ({ ...option, value: selectInputValue(option.value) }))
}
export function restoreSelectValue(value: string | number | undefined, options?: DeviceDebugOption[]) {
  return options?.find((option) => selectInputValue(option.value) === value)?.value ?? value
}
