import type { ConditionTerm } from '@jetlinks-web-core/components/ConditionFilter'
import type { InklingDevicePage } from '../api/inklingDevice'
import { getCommandsDevicesByAccessId } from '../api/link/accessConfig'
import { getInkingDevices, queryDeviceAccessDetail } from '../api/instance'
import { getPluginData } from '../api/link/plugin'
import { inklingResult } from '../utils/inklingDevice'

/**
 * 调用方提供当前用户可读的插件接入及查询范围，授权由服务端核验，编辑权限另由入口控制。
 * 两组查询均只读，可整组重试；任何一步失败都不返回部分结果，无写入或回滚。
 */
export async function loadInklingDevices(
  accessId: string,
  query: { pageIndex: number; pageSize: number; terms: ConditionTerm[] },
) {
  const page = inklingResult<InklingDevicePage>(await getCommandsDevicesByAccessId(accessId, query))
  const devices = page?.data ?? []
  const total = page?.total ?? 0
  // 必须用同一接入、同一页的外部 ID 查绑定。空页直接结束，避免空数组被解释为全量查询。
  if (!devices.length) return { devices, total, disabledKeys: [] }
  const bindings = await getInkingDevices(devices.map(device => device.id), accessId)
  const disabledKeys = (inklingResult<{ externalId: string }[]>(bindings) ?? []).map(item => item.externalId)
  return { devices, total, disabledKeys }
}

/** 接入详情按平台设备 ID 校验数据权限，插件映射仍需接入 ID 和设备 ID。缺少外部 ID 表示未映射，缺少通道不能打开编辑。 */
export async function loadDeviceMappingContext(accessId: string, internalId: string): Promise<{
  channelId: string
  externalId?: string
}> {
  const [access, mapping] = await Promise.all([
    queryDeviceAccessDetail(internalId),
    getPluginData('device', accessId, internalId),
  ])
  if (!access.success || !mapping.success || !access.result?.channelId)
    throw new Error('Failed to load device ID mapping')
  return { channelId: access.result.channelId, externalId: mapping.result?.externalId }
}
