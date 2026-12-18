import { getCommandsByAccess, getCommandsDevicesByAccessId } from './link/accessConfig'
import { getInkingDevices } from './instance'
import type { ConditionTerm } from '@jetlinks-web-core/components/ConditionFilter'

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
interface InklingResponse<T> {
  success?: boolean
  status?: number
  message?: string
  result?: T
}
export interface InklingDevicePage {
  data?: InklingDeviceOption[]
  total?: number
}

function result<T>(response: InklingResponse<T>): T | undefined {
  if (!response.success && response.status !== 200)
    throw new Error(response.message || `HTTP ${response.status || 500}`)
  return response.result
}
export async function loadInklingCommands(accessId: string) {
  const response: InklingResponse<InklingCommand[]> = await getCommandsByAccess(accessId)
  return result(response) || []
}
export async function loadInklingDevices(
  accessId: string,
  query: { pageIndex: number; pageSize: number; terms: ConditionTerm[] },
) {
  const response: InklingResponse<InklingDevicePage> = await getCommandsDevicesByAccessId(accessId, query)
  const page = result(response) || {}
  const devices = page.data || []
  // 绑定状态与当前页原子接受，避免把其他页的禁用状态用于刚返回的设备。
  const bindings: InklingResponse<{ externalId: string }[]> = devices.length
    ? await getInkingDevices(
        devices.map((device) => device.id),
        accessId,
      )
    : { success: true, result: [] }
  return { devices, total: page.total || 0, disabledKeys: (result(bindings) || []).map((item) => item.externalId) }
}
