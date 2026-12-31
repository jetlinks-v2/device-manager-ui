import type {IotDeviceTypeValue} from '../api/device-library/types'
const values:Readonly<Record<string,IotDeviceTypeValue>>={device:'device',direct:'device',directdevice:'device',childrendevice:'childrenDevice',childdevice:'childrenDevice',subdevice:'childrenDevice',gateway:'gateway',gatewaydevice:'gateway'}
/** 解析平台和旧版枚举。展示时未知值保留原文，不能当成直连设备。 */
export function parseDeviceTypeValue(deviceType?: unknown): IotDeviceTypeValue | undefined {
  const source = deviceType !== null && typeof deviceType === 'object'
    ? deviceType as { value?: unknown; name?: unknown }
    : undefined
  const text = String(source ? source.value ?? source.name ?? '' : deviceType ?? '').trim()
  const key = text.replace(/[-_]/g, '').toLowerCase()
  return Object.hasOwn(values, key) ? values[key] : undefined
}

/** 提交时沿用原有直连设备默认值。 */
export function normalizeDeviceTypeValue(deviceType?: unknown): IotDeviceTypeValue {
  return parseDeviceTypeValue(deviceType) ?? 'device'
}
