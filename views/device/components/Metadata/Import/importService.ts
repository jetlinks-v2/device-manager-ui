import { saveMetadata } from '../../../../../api/instance'
import { convertMetadata, modify } from '../../../../../api/product'
import { omit } from 'lodash-es'
import type { MetadataDocument } from '@jetlinks-web-core/components/Metadata/types'

/** 转换与保存沿用原设备/产品接口，失败不刷新宿主草稿基线。 */
export async function persistImportedMetadata(target: 'device' | 'product', id: string, document: MetadataDocument, format: string) {
  let metadata = document
  if (format === 'alink') {
    const converted = await convertMetadata('from', 'alink', omit(document, ['schema', 'profile']))
    if (!converted.success && converted.status !== 200) return { success: false, virtualRule: false }
    metadata = converted.result
  }
  const response = target === 'device'
    ? await saveMetadata(id, { ...metadata, properties: metadata.properties ?? [], functions: metadata.functions ?? [], events: metadata.events ?? [], tags: metadata.tags ?? [] })
    : await modify(id, { id, metadata: JSON.stringify(metadata) })
  return { success: response.success || response.status === 200,
    virtualRule: !!metadata.properties?.some(item => item.expands?.source === 'rule') }
}
