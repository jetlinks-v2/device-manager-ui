import { cloneDeep } from 'lodash-es'
import type { MetadataItem, MetadataValueType } from '@jetlinks-web-core/components/Metadata/types'
export interface FunctionParameter { id: string; name: string; description?: string; type: string; format?: string; options?: Array<{text?: string; value: unknown}>; json?: MetadataItem; value?: unknown; required?: boolean }
export interface FunctionDraft extends MetadataItem { id: string; name: string; table: FunctionParameter[]; json: string }
export type FunctionLabel = (item: MetadataItem, field: 'name' | 'description') => string

/** 参数初值保持原标量语义，复杂对象按已声明字段递归创建，不修改物模型定义。 */
export function initialFunctionValue(type: MetadataValueType = {}, legacy?: MetadataItem): unknown {
  if (['int', 'long', 'float', 'double'].includes(type.type || '')) return 0
  if (type.type === 'boolean') return false
  if (type.type === 'array') return []
  if (type.type === 'object') {
    const fields: MetadataItem[] = type.properties || legacy?.properties?.slice(0, 1) || []
    return Object.fromEntries(fields.filter(field => field.id).map(field => [field.id, initialFunctionValue(field.valueType, field.json)]))
  }
  return ''
}
/** 简易和 JSON 调用共享同一份定义转换，输入草稿与原始元数据分离。 */
export function createFunctionDrafts(definitions: MetadataItem[], label: FunctionLabel): FunctionDraft[] {
  return definitions.filter(definition => definition.id).map(definition => {
    const inputs: MetadataItem[] = definition.inputs || definition.properties || []
    const payload = Object.fromEntries(inputs.filter(input => input.id).map(input => [input.id, initialFunctionValue(input.valueType, input.json)]))
    return { ...cloneDeep(definition), id: definition.id!, name: label(definition, 'name') || definition.id!, description: label(definition, 'description'), json: JSON.stringify(payload),
      table: inputs.filter(input => input.id).map(input => ({ id: input.id!, name: label(input, 'name') || input.id!, description: label(input, 'description'),
        type: input.valueType?.type || '-', format: input.valueType?.format,
        options: input.valueType?.type === 'boolean' ? [{ text: input.valueType.trueText, value: String(input.valueType.trueValue) }, { text: input.valueType.falseText, value: String(input.valueType.falseValue) }] : cloneDeep(input.valueType?.elements),
        json: input.valueType?.type === 'object' ? cloneDeep(input.json?.properties?.[0]) : undefined, value: undefined, required: input.expands?.required,
      })) }
  })
}
/** 提交只省略 null/undefined，保留 0、false、空字符串及空数组。 */
export function simpleFunctionPayload(draft: FunctionDraft): Record<string, unknown> {
  return Object.fromEntries(draft.table.filter(field => field.value !== undefined && field.value !== null).map(field => [field.id,
    field.type === 'object' && typeof field.value === 'string' && field.value ? JSON.parse(field.value) : cloneDeep(field.value),
  ]))
}
