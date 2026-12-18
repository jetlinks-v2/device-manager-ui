import { request } from '@jetlinks-web/core'
import { query } from './instance'
import { queryProductList } from './product'
import type { MetricNavigationNode, MetricNavigationPage } from '../views/device/metrics/navigation/useMetricNavigator'

type Owner = { id: string; name?: string; parentId?: string; productName?: string; photoUrl?: string; state?: MetricNavigationNode['state'] }
type OwnerResponse<T = { data?: Owner[]; total?: number }> = { status?: number; success?: boolean; message?: string; result?: T }
const navigationBatchSize = 20

function requireResult<T>(response: OwnerResponse<T>) {
  if (response.success === false || (response.status && response.status >= 400)) throw new Error(response.message || String(response.status))
  return response.result
}

/** 引用名称沿原业务查询权限读取，调用方每批最多32个已列出的对象，不拉取完整目录。 */
export async function resolveMetricObjects(type: 'device' | 'product' | 'deviceGroup', ids: string[]) {
  if (!ids.length) return []
  const params = { pageIndex:0, pageSize:ids.length, terms:[{ column:'id', termType:'in', value:ids }] }
  const response: OwnerResponse = type === 'deviceGroup' ? await request.post('/device/group/_query', params)
    : await (type === 'device' ? query : queryProductList)(params)
  return (requireResult(response)?.data || []).map(item => ({ ownerId:item.id, label:item.name || item.id }))
}

/** 对象列表与精确定位使用相同授权查询，URL 中的名称和 ID 不能代替查询结果。 */
export async function queryMetricOwnerPage(type: 'device' | 'product', keyword: string, pageIndex: number, exactId?: string, signal?: AbortSignal): Promise<MetricNavigationPage> {
  const response: OwnerResponse<Owner[]> = await request.post(`/device-${type === 'device' ? 'instance' : 'product'}/_query/no-paging`, {
    paging:true, pageIndex, pageSize:exactId ? 1 : navigationBatchSize,
    includes:['id','name','photoUrl',...(type === 'device' ? ['productName','state'] : [])],
    sorts:[{ name:'name',order:'asc' },{ name:'id',order:'asc' }],
    terms: exactId ? [{ column: 'id', termType: 'eq', value: exactId }]
      : keyword.trim() ? [{ column: 'name', termType: 'like', value: `%${keyword.trim()}%` }] : [],
  }, { signal })
  const rows = requireResult(response) || []
  return { data: rows.map(item => ({ ownerId:item.id, label:item.name || item.id,
    ...(item.photoUrl ? { photoUrl:item.photoUrl } : {}),
    ...(type === 'device' && item.productName ? { productName:item.productName } : {}),
    ...(type === 'device' && item.state ? { state:item.state } : {}),
  })), hasMore:!exactId && rows.length === navigationBatchSize }
}

/** 分组导航只需要层级与名称，避免 _detail 的设备统计查询。 */
export async function queryMetricGroupTree(signal?: AbortSignal): Promise<MetricNavigationPage> {
  const response = await request.post('/device/group/_query', { paging: false, sorts: [{ name: 'sortIndex', order: 'asc' }] }, { signal }) as OwnerResponse
  const items = requireResult(response)?.data || []
  const nodes = new Map(items.map(item => [item.id, { ownerId: item.id, label: item.name || item.id } as MetricNavigationNode]))
  const roots: MetricNavigationNode[] = []
  for (const item of items) {
    const node = nodes.get(item.id)!
    const parent = item.parentId && nodes.get(item.parentId)
    if (parent && parent !== node) (parent.children ||= []).push(node)
    else roots.push(node)
  }
  return { data: roots, total: items.length }
}
