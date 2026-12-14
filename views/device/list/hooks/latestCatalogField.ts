import { objectCatalogApi, type ObjectCatalogEntry } from '@jetlinks-web-core/api/relation-objects'
import type { ConditionFilterField, ConditionFieldSuggestion, ConditionFieldSearchConfig } from '@jetlinks-web-core/components/ConditionFilter'
import { i18nText, type I18nMessages } from '@jetlinks-web-core/components/I18n'
import type { ObjectValueType } from '@jetlinks-web-core/object-capability/types'
import i18n from '@jetlinks-web-core/locales'
import { h } from 'vue'
import CatalogFieldHelp from '../components/CatalogFieldHelp.vue'
import { expandStateDurationTerms, parseStateDurationColumn, stateDurationColumn, stateDurationOperations } from './latestStateDuration'

type Translate = (key: string, params?: Record<string, unknown>) => string
const numeric = new Set(['int', 'long', 'float', 'double', 'decimal', 'number'])
const scalar = (entry: ObjectCatalogEntry) => entry.metadata.valueType && !['object', 'array'].includes(entry.metadata.valueType.type)
const metricEntry = (entry: ObjectCatalogEntry) => entry.thingType === 'metric-template'

/** 字段身份与标签分开；比较、路由和值编辑均交给 ConditionFilter。 */
export function latestCatalogSchema(column: string, entry: ObjectCatalogEntry, t: Translate): ConditionFilterField {
  return catalogSuggestion(column, entry, t).field
}

function catalogSuggestion(column: string, entry: ObjectCatalogEntry, t: Translate) {
  const schema = entry.metadata.valueType! as ObjectValueType
  const locale = String(i18n.global.locale.value)
  const messages = schema.expands?.i18nMessages as I18nMessages | undefined
  const isNumber = numeric.has(schema.type)
  const isDate = schema.type === 'date'
  const selectable = schema.type === 'enum' || schema.type === 'boolean'
  const operations = ['eq', 'not', ...(isNumber || isDate ? ['gt', 'gte', 'lt', 'lte', 'btw', 'nbtw'] : schema.type === 'string' ? ['like', 'nlike'] : []), 'in', 'nin', 'isnull', 'notnull', 'exists', 'missing']
  const unit = typeof schema.unit === 'string' ? schema.unit : ''
  const name = i18nText(entry.i18nName || entry.name || t('LatestValue.unavailable'),
    (entry.metadata.expands as { i18nMessages?: I18nMessages } | undefined)?.i18nMessages?.name, locale)
  const options = schema.type === 'boolean'
    ? [{ value: true, label: i18nText(schema.trueText || t('LatestValue.true'), messages?.trueText, locale) },
      { value: false, label: i18nText(schema.falseText || t('LatestValue.false'), messages?.falseText, locale) }]
    : (schema.elements || []).map(item => ({ value: item.value,
      label: i18nText(item.text || String(item.value), item.textI18n || messages?.[`elements.${item.value}.text`], locale) }))
  const origin = entry.objectName || entry.thingId || entry.thingType
  const group = column.startsWith('semantic.group.')
  const definitionName = entry.objectName || name
  const metric = metricEntry(entry)
  const typeDefinition = entry.definitionScope === 'type'
  const stateful = (entry.metadata.expands as Record<string, unknown> | undefined)?.valueSemantics === 'state'
  const kind = entry.memberType === 'tag' ? 'tag' : 'property'
  const sourceDescription = typeDefinition ? t('LatestValue.typeDefinition', { source: origin }) : metric ? t('LatestValue.definition', { source: definitionName }) : group
    ? t(`LatestValue.${kind}`)
    : `${origin} · ${t(`LatestValue.${kind}`)}`
  const description = `${t('LatestValue.currentValueDescription')} · ${sourceDescription}`
  const example = isNumber ? `${name} > 40${unit ? ` ${unit}` : ''}`
    : selectable && options.length ? `${name} = ${options[0].label}`
        : isDate ? t('LatestValue.dateExample', { field: name }) : t('LatestValue.textExample', { field: name })
  const valueSearch: ConditionFieldSearchConfig = {
    type: selectable ? 'select' : isNumber ? 'number' : isDate ? 'date' : 'string',
    termTypeOptions: operations,
    ...(selectable ? { options } : {}),
    ...(unit ? { componentProps: { addonAfter: unit } } : {}),
  }
  const timeOperations = ['eq', 'not', 'gt', 'gte', 'lt', 'lte', 'btw', 'nbtw']
  const scopedName = typeDefinition ? t('LatestValue.fromType', { field: name, source: origin })
    : metric ? name
    : group ? t('LatestValue.anyProduct', { field: name })
    : t('LatestValue.fromProduct', { field: name, product: origin })
  const suffix = unit ? ` · ${unit}` : ''
  const field: ConditionFilterField = {
    dataIndex: column, title: scopedName + suffix,
    description, icon: metric ? 'FunctionOutlined' : kind === 'tag' ? 'TagOutlined' : group ? 'AppstoreOutlined' : 'DashboardOutlined',
    help: () => h(CatalogFieldHelp, { column, entry }),
    example: t('LatestValue.example', { condition: example }),
    search: {
      ...valueSearch,
      routeAlias: column,
      termTypeOptions: [...operations, 'latest'],
      termOptions: [...operations, { value: 'latest', label: t('LatestValue.operator.latest') }],
      nestedTermType: 'latest',
      nestedFields: [
        { dataIndex: 'value', title: t('LatestValue.currentValue'), search: { ...valueSearch, termTypeOptions: operations.filter(operation => !['exists', 'missing'].includes(operation)) } },
        { dataIndex: 'timestamp', title: t('LatestValue.sourceTime'), search: { type: 'date', termTypeOptions: timeOperations } },
        ...(stateful ? [
          { dataIndex: 'duration', title: t('LatestValue.currentDuration'), search: { type: 'duration', termTypeOptions: timeOperations, defaultTermType: 'gt' } },
          { dataIndex: 'valueSince', title: t('LatestValue.valueSince'), search: { type: 'date', termTypeOptions: timeOperations } },
        ] : []),
      ],
    },
  }
  // 单一来源已在说明中展示，跨产品范围则始终保留在标题中。
  return { key: column, title: (group ? scopedName : name) + suffix, description, field }
}

function latestCatalogDurationField(base: ConditionFilterField, entry: ObjectCatalogEntry, t: Translate,
  state: string | number | boolean, label = String(state)): ConditionFilterField {
  const column = base.dataIndex
  const derived = stateDurationColumn(column, state)
  const name = t('LatestValue.stateDuration', { state: label })
  const source = metricEntry(entry) && entry.objectName
    ? t('LatestValue.fromProduct', { field: base.title, product: entry.objectName })
    : base.title
  return {
    dataIndex: derived,
    title: entry.definitionScope === 'type' ? name : `${name} · ${source}`,
    description: t('LatestValue.stateDurationDescription'),
    icon: 'ClockCircleOutlined', help: () => h(CatalogFieldHelp, { column, entry, stateLabel: label }), example: t('LatestValue.stateDurationExample', { field: name }),
    search: {
      type: 'duration', routeAlias: derived, termTypeOptions: stateDurationOperations, defaultTermType: 'gt',
      handleTerms: term => expandStateDurationTerms([term])[0],
    },
  }
}

/** 有限状态各自产生一个时长编辑项，约束由原声明绑定。 */
export function latestCatalogDurationFields(column: string, entry: ObjectCatalogEntry, t: Translate,
  field?: ConditionFilterField): ConditionFilterField[] {
  if ((entry.metadata.expands as Record<string, unknown> | undefined)?.valueSemantics !== 'state') return []
  const base = field ?? latestCatalogSchema(column, entry, t)
  const options = Array.isArray(base.search?.options) ? base.search.options : []
  return options.filter(option => typeof option.value === 'string' || typeof option.value === 'boolean' || typeof option.value === 'number' && Number.isFinite(option.value))
    .map(option => latestCatalogDurationField(base, entry, t, option.value, option.label || String(option.value)))
}

export function createLatestCatalogField(t: Translate): ConditionFilterField {
  return { dataIndex: 'latestCatalog', title: t('LatestValue.title'), search: {
    type: 'string',
    loadSuggestions: async (keyword, { signal, pageIndex = 0 }) => {
      const pageSize = 20
      const scope = [
        { terms: [
          { column: 'thingType', termType: 'in', value: ['product', 'metric-template'] },
          { type: 'or', terms: [{ column: 'definitionScope', termType: 'eq', value: 'type' }, { column: 'thingType', termType: 'eq', value: 'device' }] },
        ] },
        { column: 'sourceKey', termType: 'notnull', value: 1 },
      ]
      const declarationPage = objectCatalogApi.candidates({ pageIndex, pageSize, terms: scope }, signal)
      const [typeEntries, declarations, matchedEntries] = await Promise.all([
        objectCatalogApi.candidates({ pageIndex, pageSize, terms: [
          { column: 'definitionScope', termType: 'eq', value: 'type' },
          { column: 'thingType', termType: 'eq', value: 'device' },
          { column: 'sourceKey', termType: 'notnull', value: 1 },
        ] }, signal),
        declarationPage,
        keyword ? objectCatalogApi.candidates({ pageIndex, pageSize, terms: [
          ...scope,
          { column: 'keyword', termType: 'eq', value: keyword },
        ] }, signal) : declarationPage,
      ])
      const entries = [...new Map([...typeEntries, ...declarations, ...matchedEntries].map(entry => [entry.id, entry])).values()]
      const matched = new Set(matchedEntries.map(entry => entry.id))
      const candidates: ConditionFieldSuggestion[] = []
      const groups = new Set<string>()
      for (const entry of entries.filter(scalar)) {
        const add = (column: string) => {
          const suggestion = catalogSuggestion(column, entry, t)
          const addCandidate = (item: ConditionFieldSuggestion) => {
            const text = `${item.title} ${item.description || ''}`.toLocaleLowerCase()
            if (!keyword || matched.has(entry.id) || text.includes(keyword.toLocaleLowerCase())) candidates.push(item)
          }
          latestCatalogDurationFields(column, entry, t, suggestion.field).forEach(duration => addCandidate({
            key: duration.dataIndex, title: duration.title, description: duration.description, field: duration,
          }))
          if (!keyword || matched.has(entry.id)) addCandidate(suggestion)
        }
        if (metricEntry(entry) || entry.definitionScope === 'type') {
          add(`semantic.${entry.id}`)
          continue
        }
        if (entry.semanticKey && !groups.has(entry.semanticKey)) {
          groups.add(entry.semanticKey); add(`semantic.group.${entry.semanticKey}`)
        }
        add(`semantic.${entry.id}`)
      }
      return { items: candidates, hasMore: [typeEntries, declarations, matchedEntries].some(page => page.length === pageSize) }
    },
    resolveFields: async (columns, { signal }) => {
      const refs = columns.filter(column => column.startsWith('semantic.'))
      if (!refs.length) return []
      const fields = await objectCatalogApi.fields([...new Set(refs.map(column => parseStateDurationColumn(column)?.column || column))], signal)
      const declarations = new Map(fields.map(field => [field.reference.column, field.declaration]))
      return refs.flatMap(column => {
        const source = parseStateDurationColumn(column)
        const original = source?.column || column
        const entry = declarations.get(original)
        if (!entry?.sourceKey || !scalar(entry)) return []
        const base = latestCatalogSchema(original, entry, t)
        if (source) {
          const candidates = latestCatalogDurationFields(original, entry, t, base).filter(field => field.dataIndex === column)
          if (candidates.length) return candidates
          const type = entry.metadata.valueType!.type
          const declaredState = (entry.metadata.expands as Record<string, unknown> | undefined)?.valueSemantics === 'state'
          const compatible = type === 'string' ? typeof source.state === 'string'
            : numeric.has(type) ? typeof source.state === 'number' && Number.isFinite(source.state)
              : type === 'date' && (typeof source.state === 'string' || typeof source.state === 'number')
          return declaredState && compatible ? [latestCatalogDurationField(base, entry, t, source.state)] : []
        }
        return [base]
      })
    },
  } }
}
