import { cloneDeep } from 'lodash-es'
import type { ProductItem } from '../typings'
import { device } from '../../../../assets'
import { getI18nText } from '../../../../utils/i18n'

export interface ProductSaveDraft {
  id?: string
  name: string
  classifiedId?: string
  classifiedName: string
  deviceType: string
  manufacturer: string
  model: string
  describe?: string
  photoUrl: string
  type: string
  masterProductId?: string
  edgeMasterId?: string
  metadata?: string
  i18nMessages: Record<string, Record<string, string>>
}
export interface ProductCategoryNode {
  id: string
  name: string
  key?: string
  children?: ProductCategoryNode[]
}
export interface CloudProductSelection {
  masterProductId: string
  edgeMasterId: string
  productName: string
  metadata: string
}

/** 新开编辑会话使用独立草稿，取消时不会修改列表行或产品 Store。 */
export function createProductDraft(data: Partial<ProductItem> = {}, detail: Partial<ProductItem> = {}): ProductSaveDraft {
  const source = { ...data, ...detail }
  return {
    id: source.id,
    name: source.name || '',
    classifiedId: Array.isArray(source.classifiedId) ? source.classifiedId[0] : source.classifiedId || undefined,
    classifiedName: source.classifiedName || '',
    deviceType: source.deviceType?.value || '',
    manufacturer: getI18nText(source, 'manufacturer') || '',
    model: getI18nText(source, 'model') || '',
    describe: source.describe,
    photoUrl: source.photoUrl || device.deviceProduct,
    type: source.masterProductId && source.edgeMasterId ? 'template' : 'custom',
    masterProductId: source.masterProductId,
    edgeMasterId: source.edgeMasterId,
    metadata: source.metadata,
    i18nMessages: cloneDeep(source.i18nMessages || {}),
  }
}

/** 分类 key 只用于树展示，保持接口返回对象不变。 */
export function productCategoryOptions(nodes: ProductCategoryNode[]): ProductCategoryNode[] {
  return nodes.map(node => ({ ...node, key: node.id, children: node.children ? productCategoryOptions(node.children) : undefined }))
}
