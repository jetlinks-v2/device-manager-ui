import { objectCatalogApi, type ObjectCatalogEntry } from '@jetlinks-web-core/api/relation-objects'
import type { ConditionFilterField, ConditionFieldSuggestion } from '@jetlinks-web-core/components/ConditionFilter'
import { h } from 'vue'
import CatalogFieldHelp from '../components/CatalogFieldHelp.vue'

type Translate = (key: string, params?: Record<string, unknown>) => string
const numeric = new Set(['int', 'long', 'float', 'double', 'decimal', 'number'])
const scalar = (entry: ObjectCatalogEntry) => entry.metadata.valueType && !['object', 'array'].includes(entry.metadata.valueType.type)
const metricEntry = (entry: ObjectCatalogEntry) => entry.thingType === 'metric-template'

/** 字段身份与标签分开；比较、路由和值编辑均交给 ConditionFilter。 */
export function latestCatalogSchema(column: string, entry: ObjectCatalogEntry, t: Translate): ConditionFilterField {
  const schema = entry.metadata.valueType!
  const isNumber = numeric.has(schema.type)
  const isDate = schema.type === 'date'
  const selectable = schema.type === 'enum' || schema.type === 'boolean'
  const operations = ['eq', 'not', ...(isNumber || isDate ? ['gt', 'gte', 'lt', 'lte', 'btw', 'nbtw'] : schema.type === 'string' ? ['like', 'nlike'] : []), 'in', 'nin', 'isnull', 'notnull', 'exists', 'missing']
  const unit = typeof schema.unit === 'string' ? schema.unit : ''
  const name = entry.i18nName || entry.name || t('LatestValue.unavailable')
  const origin = entry.objectName || entry.thingId
  const group = column.startsWith('semantic.group.')
  const definitionName = entry.objectName || name
  const metric = metricEntry(entry)
  const kind = entry.memberType === 'tag' ? 'tag' : 'property'
  const description = metric ? t('LatestValue.definition', { source: definitionName }) : group
    ? t(`LatestValue.scope.${kind}`, { field: name })
    : `${origin} · ${t(`LatestValue.${kind}`)}`
  const example = isNumber ? `${name} > 40${unit ? ` ${unit}` : ''}`
    : schema.type === 'boolean' ? `${name} = ${t('LatestValue.true')}`
      : schema.type === 'enum' && schema.elements?.length ? `${name} = ${schema.elements[0].text || String(schema.elements[0].value)}`
        : isDate ? t('LatestValue.dateExample', { field: name }) : t('LatestValue.textExample', { field: name })
  return {
    dataIndex: column, title: `${metric ? name : group ? t('LatestValue.anyProduct', { field: name }) : t('LatestValue.fromProduct', { field: name, product: origin })}${unit ? ` · ${unit}` : ''}`,
    description, icon: metric ? 'FunctionOutlined' : kind === 'tag' ? 'TagOutlined' : group ? 'AppstoreOutlined' : 'DashboardOutlined',
    help: () => h(CatalogFieldHelp, { column, entry }),
    example: t('LatestValue.example', { condition: example }),
    search: {
      type: selectable ? 'select' : isNumber ? 'number' : isDate ? 'date' : 'string',
      termTypeOptions: operations,
      termOptions: ['exists', 'missing'].map(value => ({ value, label: t(`LatestValue.operator.${value}`) })),
      ...(selectable ? { options: schema.type === 'boolean'
        ? [{ value: true, label: t('LatestValue.true') }, { value: false, label: t('LatestValue.false') }]
        : (schema.elements || []).map(item => ({ value: item.value, label: item.text || String(item.value) })) } : {}),
      ...(unit ? { componentProps: { addonAfter: unit } } : {}),
    },
  }
}

export function createLatestCatalogField(t: Translate): ConditionFilterField {
  return { dataIndex: 'latestCatalog', title: t('LatestValue.title'), search: {
    type: 'string',
    loadSuggestions: async (keyword, { signal }) => {
      const entries = await objectCatalogApi.candidates({ pageIndex: 0, pageSize: 20, terms: [
        { column: 'thingType', termType: 'in', value: ['product', 'metric-template'] },
        { column: 'sourceKey', termType: 'notnull', value: 1 },
        { column: 'keyword', termType: 'eq', value: keyword },
      ] }, signal)
      const candidates: ConditionFieldSuggestion[] = []
      const groups = new Set<string>()
      for (const entry of entries.filter(scalar)) {
        const add = (column: string) => {
          const field = latestCatalogSchema(column, entry, t)
          const name = entry.i18nName || entry.name || t('LatestValue.unavailable')
          const unit = entry.metadata.valueType?.unit
          candidates.push({ key: column, title: column.startsWith('semantic.group.') ? field.title : `${name}${unit ? ` · ${unit}` : ''}`,
            description: field.description, field })
        }
        if (metricEntry(entry)) {
          add(`semantic.${entry.id}`)
          continue
        }
        if (entry.semanticKey && !groups.has(entry.semanticKey)) {
          groups.add(entry.semanticKey); add(`semantic.group.${entry.semanticKey}`)
        }
        add(`semantic.${entry.id}`)
      }
      return candidates
    },
    resolveFields: async (columns, { signal }) => {
      const refs = columns.filter(column => column.startsWith('semantic.'))
      if (!refs.length) return []
      const fields = await objectCatalogApi.fields(refs, signal)
      return fields.filter(field => !!field.declaration.sourceKey && scalar(field.declaration))
        .map(field => latestCatalogSchema(field.reference.column, field.declaration, t))
    },
  } }
}
