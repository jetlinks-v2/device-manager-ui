import { cloneDeep } from 'lodash-es'
import type { MetadataDocument, MetadataItem } from '@jetlinks-web-core/components/Metadata/types'

const sections = ['properties', 'functions', 'events', 'tags'] as const

/** 复制导入数据并按原有后项优先规则去重，保留根级扩展及布尔/数值原值。 */
export function prepareImportedMetadata(document: MetadataDocument, copy: boolean): MetadataDocument {
  const result = cloneDeep(document)
  for (const kind of sections) {
    const rows = result[kind]
    if (!Array.isArray(rows)) continue
    if (!copy) result[kind] = [...new Map(rows.map(row => [row.id, row])).values()]
  }
  result.functions?.forEach(item => item.inputs?.forEach((input: MetadataItem) => {
    input.expands = { required: false, ...input.expands }
  }))
  return result
}

/** 脚本必须包含实际物模型分区，避免把普通 JSON 当成模型覆盖。 */
export function parseImportedMetadata(value: string): MetadataDocument {
  const document: MetadataDocument = JSON.parse(value)
  if (!document || typeof document !== 'object' || Array.isArray(document) || !sections.some(kind => Array.isArray(document[kind]))) {
    throw new Error('Import.index.603910-56')
  }
  return document
}
