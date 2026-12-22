export interface DeviceConfigurationProperty {
  property: string
  name: string
  description?: string
  type: {
    type: string
    elements?: { value?: unknown; text?: string }[]
    falseText?: string
    falseValue?: unknown
    trueText?: string
    trueValue?: unknown
    expands?: { required?: boolean; maxLength?: number; [key: string]: unknown }
  }
}
export interface DeviceConfigurationGroup { name?: string; properties: DeviceConfigurationProperty[] }
export interface DeviceConfigurationGateway { id: string; name?: string; provider?: string; transportDetail?: { allConfig?: DeviceConfigurationGroup[] } }
export interface DeviceConfigurationAccess { provider?: string; configuration?: { gateways?: string[] } }

/** 配置展示保留枚举文案与密码掩码，0 和 false 均是有效值。 */
export function configurationDisplayValue(property: DeviceConfigurationProperty, value: unknown): unknown {
  const type = property.type
  if (type.type === 'password' && typeof value === 'string' && value.length) return '******'
  if (type.type === 'enum') return type.elements?.find(item => item.value === value)?.text || ''
  if (type.type === 'boolean') return [{ value: type.falseValue, label: type.falseText }, { value: type.trueValue, label: type.trueText }].find(item => item.value === value)?.label || ''
  return value ?? ''
}

/** 缓存不存在时不显示差异提示，避免把尚未同步的空缓存当成配置修改。 */
export function isConfigurationChanged(property: string, values: Record<string, unknown>, cached: Record<string, unknown>) {
  return cached[property] !== undefined && values[property] !== cached[property]
}
