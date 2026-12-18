import { onScopeDispose, ref } from 'vue'
import { moduleRegistry } from '@jetlinks-web-core/utils/module-registry'

export interface DeviceOrganization extends Record<string, unknown> { id: string; key: string; name: string; children?: DeviceOrganization[]; actions?: string[] }
export interface DeviceOrganizationAuthorization { targetId: string; grantedPermissions?: string[] }

/** 保留组织扩展字段，统一树节点的 ID、名称与子节点结构。 */
export function organizationNodes(value: unknown): DeviceOrganization[] {
  if (!Array.isArray(value)) return []
  return value.filter(item => item && typeof item === 'object' && item.id != null).map(item => ({
    ...item, id: String(item.id), key: String(item.id), name: String(item.name || ''), children: organizationNodes(item.children),
    actions: Array.isArray(item.actions) ? item.actions.filter((action: unknown): action is string => typeof action === 'string') : undefined,
  }))
}

/** 运行时组织 API 缺失时保留错误状态，组织查询仍使用注册模块提供的上下文。 */
export function useDeviceOrganizationDirectory() {
  const nodes = ref<DeviceOrganization[]>([]), loading = ref(false), failed = ref(false)
  let version = 0, disposed = false
  async function reload() {
    const current = ++version
    loading.value = true; failed.value = false
    try {
      const provider = moduleRegistry.getResourceItem('authentication-manager-ui', 'apis', 'getTreeData_api')
      if (typeof provider !== 'function') throw new Error('organization-provider')
      const response: unknown = await provider({ paging: false, sorts: [{ name: 'sortIndex', order: 'asc' }, { name: 'name', order: 'asc' }] })
      if (disposed || current !== version) return
      if (!response || typeof response !== 'object' || !('result' in response)) throw new Error('organization-tree')
      if ('status' in response && response.status !== 200) throw new Error('organization-tree')
      nodes.value = organizationNodes(response.result)
    } catch { if (!disposed && current === version) failed.value = true }
    finally { if (!disposed && current === version) loading.value = false }
  }
  void reload()
  onScopeDispose(() => { disposed = true; version++ })
  return { nodes, loading, failed, reload }
}
