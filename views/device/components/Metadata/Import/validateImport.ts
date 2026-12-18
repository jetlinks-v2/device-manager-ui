import type { MetadataDocument, MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import { validateMetadataFields } from '@jetlinks-web-core/components/Metadata/validation'

type Translate = (key: string, values?: number[]) => string
const requiredKeys = {
  properties: ['Import.index.603910-20', 'Import.index.603910-21', 'Import.index.603910-22'],
  functions: ['Import.index.603910-26', 'Import.index.603910-27', 'Import.index.603910-28'],
  events: ['Import.index.603910-29', 'Import.index.603910-30', 'Import.index.603910-31'],
  tags: ['Import.index.603910-38', 'Import.index.603910-39', 'Import.index.603910-40'],
} as const

/** 导入复用编辑器完整嵌套校验，领域必填字段继续使用原导入提示。 */
export async function validateImportedMetadata(document: MetadataDocument, t: Translate): Promise<void> {
  for (const kind of ['properties', 'functions', 'events', 'tags'] as const) {
    const rows = document[kind] ?? []
    if (!Array.isArray(rows)) throw new Error(t('Import.index.603910-56'))
    for (const [index, item] of rows.entries()) {
      const keys = requiredKeys[kind]
      if (!item.id) throw new Error(t(keys[0], [index + 1]))
      if (/[\u4e00-\u9fa5]/.test(item.id)) throw new Error(t(keys[1], [index + 1]))
      if (!item.name) throw new Error(t(keys[2], [index + 1]))
      if (kind === 'properties') validatePropertySource(item, index, t)
      if (kind === 'events' && !item.expands?.level) throw new Error(t('Import.index.603910-33', [index + 1]))
      if (kind === 'functions') {
        await validateMetadataFields(item.inputs ?? [], t)
        if (item.output?.type) await validateMetadataFields([{ id: 'output', name: 'output', valueType: item.output }], t)
      } else {
        await validateMetadataFields([item], t)
      }
    }
  }
}

/** 上报/规则来源的读写定义沿用既有导入约束。 */
function validatePropertySource(item: MetadataItem, index: number, t: Translate) {
  if (!item.expands?.source) throw new Error(t('Import.index.603910-24', [index + 1]))
  if (['device', 'rule'].includes(item.expands.source) && !item.expands.type) {
    throw new Error(t('Import.index.603910-25', [index + 1]))
  }
}
