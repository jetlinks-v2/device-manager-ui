import type {IotDeviceTypeValue} from '../api/device-library/types'
const values:Readonly<Record<string,IotDeviceTypeValue>>={device:'device',direct:'device',directdevice:'device',childrendevice:'childrenDevice',childdevice:'childrenDevice',subdevice:'childrenDevice',gateway:'gateway',gatewaydevice:'gateway'}
/** 兼容枚举对象和历史直连/子设备命名，提交时使用平台设备类型值。 */
export function normalizeDeviceTypeValue(deviceType?:unknown):IotDeviceTypeValue {
  const source=deviceType!==null&&typeof deviceType==='object'?deviceType as {value?:unknown;name?:unknown}:undefined
  const text=String(source?source.value??source.name??'':deviceType??'').trim()
  return values[text.replace(/[-_]/g,'').toLowerCase()]??'device'
}
