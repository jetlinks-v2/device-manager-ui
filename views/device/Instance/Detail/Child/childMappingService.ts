import { _commandByEdge, editDevice } from '../../../../../api/instance'
import type { ChildMappingDevice } from './childMappingTypes'

/** 映射批量保存沿原命令顺序执行，失败立即结束，保留前端草稿供重试。 */
export async function saveChildMapping(parentId: string, rows: ChildMappingDevice[], previous: ChildMappingDevice[]) {
  const bindInfo = rows.filter(row => row.Mapping && ['warning', 'success'].includes(row.MappingStatus || ''))
    .map(row => ({ deviceId: row.Mapping!.id, key: row.id }))
  if (previous.length) {
    const removed = await _commandByEdge(parentId, 'BatchUnbindDevice', { deviceId: previous.map(row => row.id) })
    if (!removed.success) throw new Error('mapping-unbind')
  }
  const automatic = rows.filter(row => row.Mappingtype === 'auto' && row.Mapping)
    .map(row => ({ id: row.id, name: row.name, parentId, productId: row.Mapping!.masterProductId, productName: row.Mapping!.productName }))
  if (automatic.length) {
    const created = await editDevice(automatic)
    if (!created.success) throw new Error('mapping-create')
  }
  const response = await _commandByEdge(parentId, 'BatchBindDevice', { bindInfo })
  if (!response.success) throw new Error('mapping-bind')
  return response
}

/** 组装左侧云端列表，优先按边端绑定顺序显示已映射行，保留未映射云端设备。 */
export function mappedChildRows(devices: ChildMappingDevice[], bindings: ChildMappingDevice[]): ChildMappingDevice[] {
  const mapped = bindings.flatMap(binding => {
    const row = devices.find(device => binding.id === device.id || binding.mappingId === device.id)
    return row ? [{ ...row, MappingStatus: 'success' as const, Mapping: binding }] : []
  })
  return [...mapped, ...devices.filter(device => !bindings.some(binding => binding.id === device.id || binding.mappingId === device.id))
    .map(device => ({ ...device, MappingStatus: 'none' as const }))]
}
