import { saveProductMetadata } from '../../../../api/product'
import { saveMetadata } from '../../../../api/instance'
import type { DeviceInstance } from '../../Instance/typings'
import type { ProductItem } from '../../Product/typings'
import type { MetadataDocument, MetadataItem, MetadataType } from '@jetlinks-web-core/components/Metadata/types'
import { cloneDeep } from 'lodash-es'
interface MetadataSaveResponse { success?: boolean; status?: number; result?: unknown }
const sections = ['properties', 'functions', 'events', 'tags'] as const

/** 生成待保存快照，排序及分区替换不修改当前对象或原编辑草稿。 */
export function updateMetadata<T extends ProductItem | DeviceInstance>(type: MetadataType, items: MetadataItem[], data: T): T {
  const metadata: MetadataDocument = JSON.parse(data.metadata || '{}')
  metadata[type] = cloneDeep(items || []).sort((a, b) => (b.sortsIndex || 0) - (a.sortsIndex || 0))
  return { ...cloneDeep(data), metadata: JSON.stringify(metadata) }
}

/** 设备保存只提交独立扩展，继承成员按产品标识剔除，根级扩展保持原结构。 */
export async function asyncUpdateMetadata(type: 'product' | 'device', data: ProductItem | DeviceInstance): Promise<MetadataSaveResponse> {
  if (type === 'product') return saveProductMetadata(data)
  const metadata: MetadataDocument = JSON.parse(data.metadata || '{}')
  const product: MetadataDocument = JSON.parse(('productMetadata' in data ? data.productMetadata : '') || '{}')
  const result = { ...metadata }
  for (const kind of sections) {
    if (!Array.isArray(metadata[kind])) continue
    const inherited = new Set((product[kind] || []).map(item => item.id))
    result[kind] = metadata[kind].filter(item => !inherited.has(item.id))
  }
  return saveMetadata(data.id, { ...result, properties: result.properties || [], functions: result.functions || [], events: result.events || [], tags: result.tags || [] })
}

/** 保留历史删除入口及回调参数，只返回独立快照，持久化由宿主决定。 */
export function removeMetadata<T extends ProductItem | DeviceInstance>(type: MetadataType, items: MetadataItem[], data: T,
  onEvent?: (type: 'remove', items: MetadataItem[]) => void): T {
  const metadata: MetadataDocument = JSON.parse(data.metadata || '{}')
  const removed = new Set(items.map(item => item.id))
  metadata[type] = (metadata[type] || []).filter(item => !removed.has(item.id))
  onEvent?.('remove', items)
  return { ...cloneDeep(data), metadata: JSON.stringify(metadata) }
}
