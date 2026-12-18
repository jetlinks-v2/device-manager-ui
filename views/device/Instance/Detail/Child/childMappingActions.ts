import { batchDeleteDevice, unbindBatchDevice, _undeployCloud, _deployCloud, _unbindCloud, _deleteCloud, _deploy, _undeploy } from '../../../../../api/instance'
import type { ChildMappingAction } from './childMappingTypes'

/** 保留云端单项、云端批量和云边协同三种命令契约。 */
export function executeChildMappingAction(options: { type: ChildMappingAction; parentId: string; rows: string[]; batch: boolean; way: string; edgeMapping: boolean }) {
  const { type, parentId, rows, batch, way } = options
  // 云边命令会额外下发解绑，纯平台的解绑、删除必须走设备接口。
  if (!options.edgeMapping) {
    if (type === 'unbind') return unbindBatchDevice(parentId, rows)
    if (type === 'delete') return batchDeleteDevice(rows)
  }
  if (type === 'unbind') return _unbindCloud(parentId, rows)
  if (type === 'delete') return _deleteCloud(parentId, rows, way === 'cloud' ? { syncEdge: false } : undefined)
  if (way === 'cloud' && !batch) return type === 'deploy' ? _deploy(rows[0]) : _undeploy(rows[0])
  const request = type === 'deploy' ? _deployCloud : _undeployCloud
  return request(parentId, rows, way === 'cloud' ? { syncEdge: false } : undefined)
}
