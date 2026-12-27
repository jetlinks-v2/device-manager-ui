/**
 * 传统详情引用、模型查询与 Domain 共用的物模型读法。只读取传入的快照，保留分区内顺序、
 * 扩展字段和原始值（含 0、false、null）。主体选择、权限、语言和文件交付归各入口。
 */
export type MetadataItem = Record<string, unknown>
export const METADATA_SECTIONS = ['properties', 'functions', 'events', 'tags'] as const
export type MetadataSection = typeof METADATA_SECTIONS[number]
type SectionSelection = MetadataSection | 'all'

const isRecord = (value: unknown): value is MetadataItem => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
)

export const parseJsonObject = (value: unknown): MetadataItem => {
  if (isRecord(value)) return value
  if (typeof value !== 'string' || !value.trim()) return {}
  try {
    const parsed: unknown = JSON.parse(value)
    return isRecord(parsed) ? parsed : {}
  } catch {
    // 旧设备可能只有未初始化或损坏的 JSON，引用和只读查询按空模型展示。
    return {}
  }
}

const isSection = (value: unknown): value is MetadataSection => METADATA_SECTIONS.some(key => key === value)

export const normalizeMetadataSection = (section: unknown): SectionSelection => {
  const key = String(section ?? '').trim()
  return isSection(key) ? key : 'all'
}

// 调用方决定能否接受分隔符字符串。此处只过滤分区，保留指定顺序和重复项。
export const normalizeMetadataTypes = (types: readonly unknown[]) => {
  const valid = types.filter(isSection)
  return valid.length ? valid : [...METADATA_SECTIONS]
}

// 历史模型的数组内可能混有空占位。展示和检索只访问对象，计数和 JSON 导出保留原值与原序。
const rawItems = (value: unknown): unknown[] => Array.isArray(value) ? value : []
export const metadataFields = (value: unknown) => rawItems(value).filter(isRecord)

// 旧模型用 key 和 dataType。只规范化展示与搜索用的值，空白 id 才回退，数值 0 是有效标识。
export const metadataItemId = (item: MetadataItem) => String(item.id ?? '').trim() || String(item.key ?? '').trim()
export const metadataValueType = (item: MetadataItem) => item.valueType || item.dataType

const NUMERIC_PROPERTY_VALUE_TYPES = new Set([
  'int', 'float', 'double', 'long', 'number', 'integer', 'short', 'byte', 'decimal',
])
export const isNumericPropertyType = (type: unknown) =>
  typeof type === 'string' && NUMERIC_PROPERTY_VALUE_TYPES.has(type.toLowerCase())

/** The model owns both the canonical unit and its label, independently of the observed value. */
export const propertyUnits = (property: MetadataItem) => {
  const value = metadataValueType(property)
  const valueType = isRecord(value) ? value : {}
  const expands = isRecord(valueType.expands) ? valueType.expands : {}
  const text = (input: unknown) => String(input ?? '').trim()
  return {
    unit: text(valueType.unit || expands.unit) || undefined,
    unitLabel: [valueType.unitName, valueType.unitText, valueType.unitLabel,
      expands.unitName, expands.unitText, expands.unitLabel].map(text).find(Boolean),
  }
}

export const metadataSectionItems = (metadata: MetadataItem, section: string): MetadataItem[] => (
  isSection(section) ? metadataFields(metadata[section]) : METADATA_SECTIONS.flatMap(type =>
    metadataFields(metadata[type]).map(item => ({ ...item, __type: type })))
)

export const metadataCounts = (metadata: MetadataItem) => Object.fromEntries(
  METADATA_SECTIONS.map(key => [key, rawItems(metadata[key]).length]),
)

// limit 按分区分别生效。文件导出省略 limit，始终从原始快照取数，不复用内联样本。
export const pickMetadataSections = (metadata: MetadataItem, section: SectionSelection, limit?: number) => (
  Object.fromEntries((section === 'all' ? METADATA_SECTIONS : [section]).map(key => [
    key, rawItems(metadata[key]).slice(0, limit),
  ]))
)

// 对象和枚举的展示预算分别为 6 个字段、8 个元素，不裁剪模型 JSON，也不换算单位或精度。
export const dataTypeText = (valueType: unknown): string => {
  if (!valueType) return 'unknown'
  if (typeof valueType === 'string') return valueType
  if (!isRecord(valueType)) return 'object'
  const type = valueType.type || valueType.id || 'object'
  if (type === 'array') return `array<${dataTypeText(valueType.elementType)}>`
  if (type === 'object' && Array.isArray(valueType.properties)) {
    const props = metadataFields(valueType.properties).slice(0, 6)
      .map(fieldText).join(', ')
    return props ? `object{${props}}` : 'object'
  }
  const elements = metadataFields(valueType.elements).slice(0, 8)
  return elements.length
    ? `${type}(${elements.map(item => `${item.text || item.label || item.value}:${item.value}`).join(', ')})`
    : String(type)
}

// 仅展示设备声明的访问方式，单个字符串（包括逗号串）保持原文，不能据此决定读写授权。
export const propertyAccessText = (item: MetadataItem) => {
  const raw = isRecord(item?.expands) ? item.expands.type : undefined
  return Array.isArray(raw) ? raw.join('/') : raw ? String(raw) : ''
}

const searchValueType = (type: MetadataSection, item: MetadataItem) => dataTypeText(
  metadataValueType(item) || item.output
  || (type === 'events' && Array.isArray(item.properties) ? { properties: item.properties } : undefined),
)

export const metadataMatch = (type: MetadataSection, item: MetadataItem, typeName: string) => ({
  type,
  typeName,
  id: metadataItemId(item),
  name: item.name,
  description: item.description,
  valueType: searchValueType(type, item),
  ...(type === 'properties' ? propertyUnits(item) : {}),
  access: type === 'properties' ? propertyAccessText(item) : undefined,
  inputs: type === 'functions' ? metadataFields(item.inputs).map(input => ({
    id: metadataItemId(input), name: input.name, valueType: dataTypeText(metadataValueType(input)),
  })) : undefined,
})

export const searchMetadataPage = (
  metadata: MetadataItem,
  keyword: string,
  types: MetadataSection[],
  limit: number,
  typeName: (section: MetadataSection) => string,
) => {
  const lower = keyword.toLowerCase()
  // 名称可用于 @ 展示，但端口需要真实标识。先排除无法投影的项，避免占用命中配额和摘要计数。
  const found = types.flatMap(type => metadataFields(metadata[type]).map(item => ({ type, item })))
    .filter(({ item }) => !!metadataItemId(item))
    .filter(({ type, item }) => !lower || [
      item.id, item.key, item.name, item.description, item.type, searchValueType(type, item),
    ].filter(value => value != null && value !== '').join(' ').toLowerCase().includes(lower))
  return {
    total: found.length,
    matches: found.slice(0, limit).map(({ type, item }) => metadataMatch(type, item, typeName(type))),
  }
}

export const fuzzySearchMetadata = (...args: Parameters<typeof searchMetadataPage>) => searchMetadataPage(...args).matches

const escapeCell = (value: unknown) => String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')
const fieldText = (field: MetadataItem): string => `${metadataItemId(field) || '--'}:${dataTypeText(metadataValueType(field))}`
const fieldList = (fields: unknown) => metadataFields(fields).map(fieldText).join(', ') || '--'

interface MetadataTableCopy {
  heading: (section: MetadataSection, count: number) => string
  header: (section: MetadataSection) => string
  empty: string
  // 只有 Domain 接受旧产品事件的扩展类型和嵌套输出，详情仍展示设备本身的声明。
  eventFallback?: (item: MetadataItem) => { type: unknown; properties: unknown }
}

export const metadataMarkdownTables = (
  metadata: MetadataItem, section: SectionSelection, limit: number | undefined, copy: MetadataTableCopy,
) => {
  const lines: string[] = []
  const sections: readonly MetadataSection[] = section === 'all' ? METADATA_SECTIONS : [section]
  for (const key of sections) {
    const items = metadataFields(metadata[key])
    lines.push(copy.heading(key, items.length), '')
    if (!items.length) {
      lines.push(copy.empty, '')
      continue
    }
    lines.push(copy.header(key), key === 'tags' ? '| --- | --- | --- | --- |' : '| --- | --- | --- | --- | --- |')
    for (const item of items.slice(0, limit)) {
      const id = metadataItemId(item)
      let cells: unknown[]
      if (key === 'properties') {
        cells = [id, item.name, dataTypeText(metadataValueType(item)), propertyAccessText(item), item.description]
      } else if (key === 'functions') {
        cells = [id, item.name, fieldList(item.inputs), dataTypeText(item.output), item.description]
      } else if (key === 'events') {
        const fallback = copy.eventFallback?.(item)
        cells = [id, item.name, item.type || fallback?.type || '--', fieldList(item.properties || fallback?.properties), item.description]
      } else {
        cells = [id, item.name, dataTypeText(metadataValueType(item)), item.description]
      }
      lines.push(`| ${cells.map(escapeCell).join(' | ')} |`)
    }
    lines.push('')
  }
  return lines
}
