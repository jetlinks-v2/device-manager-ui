/** 把人会说的读数名称解析成现有 latest 条件。不按具体字段或原句分支。 */
import {
  catalogEntryUnit,
  catalogEntryValueType,
  DEVICE_CATALOG_CANDIDATE_SCOPE,
  DEVICE_CATALOG_PAGE_SIZE,
  isNumericValueType,
  isScalarCatalogEntry,
  isStateCatalogEntry,
  nonEmptyText,
} from '../list/hooks/latestCatalogEntry.ts'

const COMPARE_OPS = ['eq', 'not', 'gt', 'gte', 'lt', 'lte', 'btw'] as const
const READING_ASPECTS = ['value', 'time', 'since', 'duration'] as const
const ASPECT_COLUMN: Record<CatalogReadingAspect, CatalogReadingClause['column']> = {
  value: 'value',
  time: 'timestamp',
  since: 'valueSince',
  duration: 'duration',
}
const DURATION_MULTIPLIERS: Record<string, number> = {
  毫秒: 1, ms: 1,
  秒: 1_000, s: 1_000,
  分钟: 60_000, 分: 60_000, m: 60_000,
  小时: 3_600_000, 时: 3_600_000, h: 3_600_000,
  天: 86_400_000, d: 86_400_000,
}
const DURATION_TEXT = /^(\d+(?:\.\d+)?)\s*(毫秒|分钟|小时|ms|秒|分|时|天|s|m|h|d)$/i
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/

export type CatalogReadingOp = typeof COMPARE_OPS[number]
export type CatalogReadingAspect = typeof READING_ASPECTS[number]

export interface CatalogReadingCompare {
  op: CatalogReadingOp
  value: unknown
}

export interface CatalogReadingCondition {
  name: string
  value?: CatalogReadingCompare
  time?: CatalogReadingCompare
  since?: CatalogReadingCompare
  duration?: CatalogReadingCompare
}

export interface CatalogReadingEntry {
  id: string
  thingType?: string
  definitionScope?: string
  thingId?: string | null
  semanticKey?: string
  name?: string
  i18nName?: string
  objectName?: string
  metadata?: {
    valueType?: {
      type?: string
      unit?: string
      elements?: ReadonlyArray<{ value: unknown; text?: string }>
      trueText?: string
      falseText?: string
      trueValue?: unknown
      falseValue?: unknown
    }
    expands?: { valueSemantics?: unknown }
  }
}

export interface CatalogReadingClause {
  column: 'value' | 'timestamp' | 'valueSince' | 'duration'
  termType: CatalogReadingOp
  value: unknown
}

export interface CatalogReadingTerm {
  column: string
  termType: 'latest'
  value: CatalogReadingClause[]
}

export interface CatalogReadingMatched {
  name: string
  source: string
  unit?: string
  sourceId?: string
}

export interface CatalogReadingCandidate extends CatalogReadingMatched {
  valueType: string
}

export interface CatalogReadingOption {
  value: unknown
  text?: string
}

export type CatalogReadingProblem =
  | { status: 'candidates'; name: string; candidates: CatalogReadingCandidate[] }
  | { status: 'unmatched'; name: string }
  | { status: 'unsupported'; name: string; aspect: 'since' | 'duration'; supported: readonly ['value', 'time'] }
  | { status: 'options'; name: string; options: CatalogReadingOption[] }
  | { status: 'invalid'; name?: string; aspect?: CatalogReadingAspect | 'condition' }

export type CatalogReadingPlan =
  | { ok: true; terms: CatalogReadingTerm[]; matched: CatalogReadingMatched[] }
  | { ok: false; problem: CatalogReadingProblem }

export interface CompactDeviceLatestValue {
  name: string
  value: unknown
  unit?: string
  timestamp?: number
  valueSince?: number
  durationMillis?: number
  origin?: string
  state?: string
}

interface ReadingOption {
  value: unknown
  text?: string
  aliases: unknown[]
}

interface ReadingField {
  column: string
  entries: CatalogReadingEntry[]
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  !!value && typeof value === 'object' && !Array.isArray(value)
)

const hasOwn = (target: object, key: string) => Object.prototype.hasOwnProperty.call(target, key)

const sameText = (left: unknown, right: unknown) => (
  String(left).trim().toLowerCase() === String(right).trim().toLowerCase()
)

const finiteNumber = (value: unknown) => (
  typeof value === 'number' && Number.isFinite(value) ? value : undefined
)

const entryLabels = (entry: CatalogReadingEntry) => (
  [entry.name, entry.i18nName].map(nonEmptyText).filter((value): value is string => !!value)
)

const readEntry = (value: unknown): CatalogReadingEntry | undefined => {
  if (!isRecord(value)) return undefined
  const id = nonEmptyText(value.id)
  if (!id) return undefined
  const metadata = isRecord(value.metadata) ? value.metadata : undefined
  const valueType = metadata && isRecord(metadata.valueType) ? metadata.valueType : undefined
  const expands = metadata && isRecord(metadata.expands) ? metadata.expands : undefined
  const elements = valueType && Array.isArray(valueType.elements)
    ? valueType.elements.flatMap((item) => (
      isRecord(item) && hasOwn(item, 'value')
        ? [{ value: item.value, text: nonEmptyText(item.text) }]
        : []
    ))
    : undefined
  return {
    id,
    thingType: nonEmptyText(value.thingType),
    definitionScope: nonEmptyText(value.definitionScope),
    thingId: typeof value.thingId === 'string' ? value.thingId : value.thingId == null ? null : undefined,
    semanticKey: nonEmptyText(value.semanticKey),
    name: nonEmptyText(value.name),
    i18nName: nonEmptyText(value.i18nName),
    objectName: nonEmptyText(value.objectName),
    metadata: {
      ...(valueType ? {
        valueType: {
          type: nonEmptyText(valueType.type),
          unit: nonEmptyText(valueType.unit),
          elements,
          trueText: nonEmptyText(valueType.trueText),
          falseText: nonEmptyText(valueType.falseText),
          trueValue: valueType.trueValue,
          falseValue: valueType.falseValue,
        },
      } : {}),
      ...(expands ? { expands: { valueSemantics: expands.valueSemantics } } : {}),
    },
  }
}

/** 目录候选查询与列表页当前读数字段使用同一范围，再按名称关键词收窄。 */
export const catalogReadingCandidateQuery = (name: string) => ({
  pageIndex: 0,
  pageSize: DEVICE_CATALOG_PAGE_SIZE,
  terms: [...DEVICE_CATALOG_CANDIDATE_SCOPE, { column: 'keyword', termType: 'eq', value: name }],
})

export const readCatalogReadingConditions = (value: unknown): CatalogReadingCondition[] | CatalogReadingProblem => {
  if (value == null) return []
  if (!Array.isArray(value) || value.length > 8) return { status: 'invalid', aspect: 'condition' }
  const conditions: CatalogReadingCondition[] = []
  for (const item of value) {
    if (!isRecord(item)) return { status: 'invalid', aspect: 'condition' }
    const name = nonEmptyText(item.name)
    if (!name) return { status: 'invalid', aspect: 'condition' }
    const condition: CatalogReadingCondition = { name }
    for (const aspect of READING_ASPECTS) {
      if (!hasOwn(item, aspect) || item[aspect] == null) continue
      const raw = item[aspect]
      if (!isRecord(raw) || typeof raw.op !== 'string' || !COMPARE_OPS.includes(raw.op as CatalogReadingOp) || !hasOwn(raw, 'value')) {
        return { status: 'invalid', name, aspect }
      }
      condition[aspect] = { op: raw.op as CatalogReadingOp, value: raw.value }
    }
    if (!READING_ASPECTS.some((aspect) => condition[aspect])) return { status: 'invalid', name, aspect: 'condition' }
    conditions.push(condition)
  }
  return conditions
}

/** 有读数条件时把 filter 收进同一个 terms。setFilter 会覆盖 terms，而 terms 非空时又会忽略 filter。 */
export const attachCatalogReadingTerms = <T extends Record<string, unknown>>(
  body: T,
  terms: readonly CatalogReadingTerm[] | undefined,
): T => {
  if (!terms?.length) return body
  const { filter, ...rest } = body
  const ordinary = isRecord(filter)
    ? Object.entries(filter).map(([key, value]) => (
      key.startsWith('$or$') ? { column: key.slice(4), value, type: 'or' } : { column: key, value }
    ))
    : []
  return { ...rest, terms: [...ordinary, ...terms] } as unknown as T
}

const fieldSource = (entries: readonly CatalogReadingEntry[]) => {
  const names = [...new Set(entries.map((entry) => entry.objectName).filter((value): value is string => !!value))]
  if (names.length === 1) return names[0]
  return entries.find((entry) => entry.thingType)?.thingType || ''
}

const describedReading = (entries: readonly CatalogReadingEntry[], requested: string): CatalogReadingMatched => {
  const name = entries.flatMap(entryLabels).find((label) => label.toLowerCase() === requested)
    || entryLabels(entries[0])[0]
    || requested
  const unit = entries.map(catalogEntryUnit).find(Boolean)
  const firstId = entries[0]?.thingId
  const sourceId = typeof firstId === 'string' && firstId.trim() && entries.every((entry) => entry.thingId === firstId)
    ? firstId
    : undefined
  return {
    name,
    source: fieldSource(entries),
    ...(unit ? { unit } : {}),
    ...(sourceId ? { sourceId } : {}),
  }
}

/** since / duration 只在状态读数里定字段。精确的状态名称优先；都不是状态时用同页状态读数，不再查目录。 */
const selectFields = (
  entries: readonly unknown[],
  name: string,
  productId?: string,
  productName?: string,
  stateAspect?: 'since' | 'duration',
): ReadingField[] | CatalogReadingProblem => {
  const page = Array.isArray(entries) ? entries : []
  const scalars = page.flatMap((item) => {
    const entry = readEntry(item)
    return entry && isScalarCatalogEntry(entry) ? [entry] : []
  })
  const wanted = name.trim().toLowerCase()
  const exact = scalars.filter((entry) => entryLabels(entry).some((label) => label.toLowerCase() === wanted))
  let pool = exact.length ? exact : scalars
  if (stateAspect) {
    const exactState = exact.filter(isStateCatalogEntry)
    const stateReadings = exactState.length ? exactState : scalars.filter(isStateCatalogEntry)
    if (!stateReadings.length) {
      return scalars.length
        ? { status: 'unsupported', name, aspect: stateAspect, supported: ['value', 'time'] }
        : { status: 'unmatched', name }
    }
    pool = stateReadings
  }
  const fields = new Map<string, ReadingField>()
  for (const entry of pool) {
    const isType = entry.definitionScope === 'type'
    if (!isType && productId && entry.thingId !== productId) continue
    const grouped = !isType && !!entry.semanticKey && !productId
    const key = isType
      ? `type:${entry.id}`
      : entry.semanticKey
        ? (productId ? `product:${productId}:${entry.semanticKey}` : `group:${entry.semanticKey}`)
        : `entry:${entry.id}`
    const current = fields.get(key)
    if (current) current.entries.push(entry)
    else fields.set(key, { column: grouped ? `semantic.group.${entry.semanticKey}` : `semantic.${entry.id}`, entries: [entry] })
  }
  let selected = [...fields.values()]
  if (!selected.length) return { status: 'unmatched', name }
  const wantedProduct = !productId && productName ? productName.trim().toLowerCase() : ''
  if (wantedProduct && selected.length > 1) {
    const exactSources = selected.filter((field) => fieldSource(field.entries).toLowerCase() === wantedProduct)
    const narrowed = exactSources.length
      ? exactSources
      : selected.filter((field) => fieldSource(field.entries).toLowerCase().includes(wantedProduct))
    if (narrowed.length) selected = narrowed
  }
  if (selected.length === 1) return selected
  return {
    status: 'candidates',
    name,
    candidates: selected.slice(0, Math.min(page.length, DEVICE_CATALOG_PAGE_SIZE)).map((field) => ({
      ...describedReading(field.entries, wanted),
      valueType: catalogEntryValueType(field.entries[0]) || '',
    })),
  }
}

const readingOptions = (entry: CatalogReadingEntry): ReadingOption[] => {
  const valueType = entry.metadata?.valueType
  if (valueType?.type === 'boolean') {
    return [
      { value: true, ...(valueType.trueText ? { text: valueType.trueText } : {}), aliases: valueType.trueValue == null ? [] : [valueType.trueValue] },
      { value: false, ...(valueType.falseText ? { text: valueType.falseText } : {}), aliases: valueType.falseValue == null ? [] : [valueType.falseValue] },
    ]
  }
  if (valueType?.type === 'enum') {
    return (valueType.elements || []).map((element) => ({
      value: element.value,
      ...(element.text ? { text: element.text } : {}),
      aliases: [],
    }))
  }
  return []
}

const matchesOption = (raw: unknown, option: ReadingOption) => {
  if (Object.is(raw, option.value) || option.aliases.some((alias) => Object.is(raw, alias))) return true
  if (typeof raw !== 'string' && typeof raw !== 'number' && typeof raw !== 'boolean') return false
  return sameText(raw, option.value)
    || option.aliases.some((alias) => sameText(raw, alias))
    || (!!option.text && sameText(raw, option.text))
}

const mapChoice = (raw: unknown, entries: readonly CatalogReadingEntry[]): unknown | CatalogReadingOption[] => {
  const type = catalogEntryValueType(entries[0])
  if (type !== 'enum' && type !== 'boolean') return raw
  const options = entries.flatMap(readingOptions)
  const matched = [...new Set(options.filter((option) => matchesOption(raw, option)).map((option) => option.value))]
  if (matched.length === 1) return matched[0]
  const declared: CatalogReadingOption[] = []
  for (const { value, text } of options) {
    if (!declared.some((item) => Object.is(item.value, value) && item.text === text)) {
      declared.push(text ? { value, text } : { value })
    }
  }
  return declared
}

const decimalNumber = (value: unknown) => {
  const number = finiteNumber(value)
  if (number !== undefined) return number
  if (typeof value !== 'string' || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value.trim())) return undefined
  const parsed = Number(value.trim())
  return Number.isFinite(parsed) ? parsed : undefined
}

const durationMillis = (value: unknown): number | undefined => {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : undefined
  if (typeof value !== 'string') return undefined
  const match = value.trim().match(DURATION_TEXT)
  if (!match) return undefined
  const millis = Number(match[1]) * DURATION_MULTIPLIERS[match[2].toLowerCase()]
  const rounded = Math.round(millis)
  return Number.isSafeInteger(rounded) && Math.abs(millis - rounded) < 1e-6 ? rounded : undefined
}

const timeValue = (value: unknown): string | number | undefined => {
  const number = finiteNumber(value)
  if (number !== undefined) return number
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (ISO_DATE.test(text)) return text
  if (!/^-?\d+$/.test(text)) return undefined
  const parsed = Number(text)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

const normalizeCompared = (
  aspect: CatalogReadingAspect,
  raw: unknown,
  entries: readonly CatalogReadingEntry[],
): unknown | undefined => {
  if (aspect === 'duration') return durationMillis(raw)
  if (aspect === 'time' || aspect === 'since') return timeValue(raw)
  if (isNumericValueType(catalogEntryValueType(entries[0]))) return decimalNumber(raw) ?? raw
  return raw
}

const resolveOne = (
  entries: readonly unknown[],
  condition: CatalogReadingCondition,
  productId?: string,
  productName?: string,
): { term: CatalogReadingTerm; matched: CatalogReadingMatched } | CatalogReadingProblem => {
  const stateAspect = condition.since ? 'since' : condition.duration ? 'duration' : undefined
  const selected = selectFields(entries, condition.name, productId, productName, stateAspect)
  if (!Array.isArray(selected)) return selected
  const field = selected[0]
  const clauses: CatalogReadingClause[] = []
  for (const aspect of READING_ASPECTS) {
    const compare = condition[aspect]
    if (!compare) continue
    const values = compare.op === 'btw'
      ? (Array.isArray(compare.value) && compare.value.length === 2 ? compare.value : undefined)
      : (Array.isArray(compare.value) ? undefined : [compare.value])
    if (!values) return { status: 'invalid', name: condition.name, aspect }
    const stored: unknown[] = []
    for (const value of values) {
      const mapped = aspect === 'value' ? mapChoice(value, field.entries) : value
      if (Array.isArray(mapped)) return { status: 'options', name: condition.name, options: mapped }
      const normalized = normalizeCompared(aspect, mapped, field.entries)
      if (normalized === undefined) return { status: 'invalid', name: condition.name, aspect }
      stored.push(normalized)
    }
    clauses.push({
      column: ASPECT_COLUMN[aspect],
      termType: compare.op,
      value: compare.op === 'btw' ? stored : stored[0],
    })
  }
  return {
    term: { column: field.column, termType: 'latest', value: clauses },
    matched: describedReading(field.entries, condition.name.trim().toLowerCase()),
  }
}

/** 精简透出 /device-instance/detail/_query 返回的 latestValues，保留展示语义，不暴露目录哈希。 */
export const compactLatestValues = (raw: unknown): CompactDeviceLatestValue[] | undefined => {
  if (!Array.isArray(raw) || !raw.length) return undefined
  const items: CompactDeviceLatestValue[] = []
  for (const entry of raw) {
    if (!isRecord(entry)) continue
    const name = nonEmptyText(entry.name) || ''
    const hasValue = hasOwn(entry, 'value')
    if (!name && !hasValue) continue
    const valueType = isRecord(entry.valueType) ? entry.valueType : undefined
    const unit = nonEmptyText(entry.unit) ?? nonEmptyText(valueType?.unit)
    const timestamp = finiteNumber(entry.timestamp)
    const valueSince = finiteNumber(entry.valueSince)
    const durationMillisValue = finiteNumber(entry.durationMillis)
    const origin = nonEmptyText(entry.origin)
    const state = nonEmptyText(entry.state)
    items.push({
      name,
      value: hasValue ? entry.value : null,
      ...(unit ? { unit } : {}),
      ...(timestamp !== undefined ? { timestamp } : {}),
      ...(valueSince !== undefined ? { valueSince } : {}),
      ...(durationMillisValue !== undefined ? { durationMillis: durationMillisValue } : {}),
      ...(origin ? { origin } : {}),
      ...(state ? { state } : {}),
    })
  }
  return items.length ? items : undefined
}

export const resolveCatalogReadings = (
  items: readonly { entries: readonly unknown[]; condition: CatalogReadingCondition }[],
  productId?: string,
  productName?: string,
): CatalogReadingPlan => {
  const terms: CatalogReadingTerm[] = []
  const matched: CatalogReadingMatched[] = []
  for (const item of items) {
    const resolved = resolveOne(item.entries, item.condition, productId, productName)
    if (!('term' in resolved)) return { ok: false, problem: resolved }
    terms.push(resolved.term)
    matched.push(resolved.matched)
  }
  return { ok: true, terms, matched }
}
