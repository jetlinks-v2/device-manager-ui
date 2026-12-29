import { getCommandsByAccess } from './link/accessConfig'
import { inklingResult } from '../utils/inklingDevice'

export interface InklingDeviceOption {
  id: string
  name?: string
  disabled?: boolean
  [key: string]: unknown
}
export interface InklingCommand {
  id: string
  expands?: { terms?: { id: string; name: string; valueType: { type: string } }[] }
}
export interface InklingDevicePage {
  data?: InklingDeviceOption[]
  total?: number
}

// 命令元数据可缺省，调用方仍可尝试加载无分页的设备列表。
export async function loadInklingCommands(accessId: string) {
  return inklingResult<InklingCommand[]>(await getCommandsByAccess(accessId)) ?? []
}
