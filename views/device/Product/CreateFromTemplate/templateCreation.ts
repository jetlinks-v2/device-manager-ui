import type { ProductItem } from '../typings'
export type TemplateItem = Partial<ProductItem> & { id: string; description?: string }

export interface TemplateProductDraft { id?: string; name: string; photoUrl: string; deviceType: string; describe?: string }
export interface TemplateTagNode { id: string; key?: string; name: string; value?: string; children?: TemplateTagNode[] }
export interface TemplateTagOption extends Omit<TemplateTagNode, 'children'> { key: string; children?: TemplateTagOption[] }
export interface TemplateSearchTerm { column?: string; termType?: string; value?: unknown; terms?: TemplateSearchTerm[]; type?: string }

/** 标签树转换保持接口数据不变，key 与选择值都按字符串比较。 */
export function templateTagOptions(nodes: TemplateTagNode[]): TemplateTagOption[] {
  return nodes.map(node => ({ ...node, id: String(node.id), key: String(node.id),
    value: node.value == null ? node.value : String(node.id), children: node.children ? templateTagOptions(node.children) : undefined }))
}

/** 固定启用条件与标签范围只在请求侧合并，搜索草稿保持独立。 */
export function templateQueryTerms(search: TemplateSearchTerm[], tagId?: string): TemplateSearchTerm[] {
  return [
    { column: 'state', termType: 'eq', value: 'enabled' },
    ...search,
    ...(tagId ? [{ column: 'id$tag-bind', value: [
      { column: 'tagId$common-tag-child', value: [tagId] },
      { column: 'targetType', termType: 'eq', value: 'product-template' },
    ] }] : []),
  ]
}

/** 只继承既有模板字段，用户输入覆盖产品身份与展示信息。 */
export function templateProductPayload(draft: TemplateProductDraft, template: TemplateItem) {
  return { ...draft, id: draft.id || undefined, templateId: template.id,
    classifiedId: template.classifiedId, classifiedName: template.classifiedName, accessId: template.accessId, accessName: template.accessName,
    accessProvider: template.accessProvider, messageProtocol: template.messageProtocol, transportProtocol: template.transportProtocol,
    protocolName: template.protocolName, metadata: template.metadata, configuration: template.configuration, storePolicy: template.storePolicy }
}
