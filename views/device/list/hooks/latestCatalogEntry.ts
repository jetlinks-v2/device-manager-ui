const NUMERIC_VALUE_TYPES = new Set([
  'byte',
  'short',
  'int',
  'long',
  'float',
  'double',
  'decimal',
  'number',
])

export interface CatalogQueryTerm {
  column?: string
  termType?: string
  value?: unknown
  type?: 'and' | 'or'
  terms?: readonly CatalogQueryTerm[]
}

export interface CatalogEntryLike {
  metadata?: {
    valueType?: { type?: unknown; unit?: unknown }
    expands?: unknown
  }
}

export const DEVICE_CATALOG_PAGE_SIZE = 20
export const METRIC_TEMPLATE_THING_TYPE = 'metric-template'

/** 设备列表筛选与首页读数检索共用的目录候选查询范围。 */
export const DEVICE_CATALOG_CANDIDATE_SCOPE: readonly CatalogQueryTerm[] = [
  {
    terms: [
      { column: 'thingType', termType: 'in', value: ['product', METRIC_TEMPLATE_THING_TYPE] },
      {
        type: 'or',
        terms: [
          { column: 'definitionScope', termType: 'eq', value: 'type' },
          { column: 'thingType', termType: 'eq', value: 'device' },
        ],
      },
    ],
  },
  { column: 'sourceKey', termType: 'notnull', value: 1 },
]

export const nonEmptyText = (value: unknown): string | undefined => (
  typeof value === 'string' && value.trim() ? value.trim() : undefined
)

export const catalogEntryValueType = (entry: CatalogEntryLike | undefined): string | undefined => (
  nonEmptyText(entry?.metadata?.valueType?.type)
)

export const catalogEntryUnit = (entry: CatalogEntryLike | undefined): string | undefined => (
  nonEmptyText(entry?.metadata?.valueType?.unit)
)

export const isNumericValueType = (type: unknown): boolean => (
  typeof type === 'string' && NUMERIC_VALUE_TYPES.has(type)
)

export const isScalarCatalogEntry = (entry: CatalogEntryLike | undefined): boolean => {
  const type = catalogEntryValueType(entry)
  return !!type && type !== 'object' && type !== 'array'
}

export const isStateCatalogEntry = (entry: CatalogEntryLike | undefined): boolean => {
  const expands = entry?.metadata?.expands
  return !!expands && typeof expands === 'object' && !Array.isArray(expands)
    && 'valueSemantics' in expands && expands.valueSemantics === 'state'
}
