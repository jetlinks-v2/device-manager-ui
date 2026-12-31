import { computed, type Ref } from 'vue'
import type { RuleItem } from 'async-validator'
import type { ColumnProps } from 'ant-design-vue/es/table'
import type { MetadataItem, MetadataType, MetadataValueType } from '@jetlinks-web-core/components/Metadata/types'
import { omit } from 'lodash-es'
import i18n from '@jetlinks-web-core/locales'
export { useGetUnit } from '../../../../../components/Metadata/context'
export { useUnit, useSaveUnit } from './hooks/useMetadataUnits'
export interface MetadataColumn extends Omit<ColumnProps, 'dataIndex' | 'title'> {
  dataIndex: string
  title?: string
  helpKey?: string
  minWidth?: number
  filter?: boolean
  form?: { required?: boolean; rules?: RuleItem[] }
}

/** 保留旧列校验入口，原始类型约束使用当前语言文案。 */
export function validatorConfig(value?: MetadataValueType) {
  const t = i18n.global.t
  if (value?.type === 'enum' && !value.elements?.length) return Promise.reject(t('Base.columns.448718-6'))
  if (value?.type === 'array' && !value.elementType?.type) return Promise.reject(t('Base.columns.448718-7'))
  if (value?.type === 'date' && !value.format) return Promise.reject(t('Base.columns.448718-9'))
  if (value?.type === 'file' && (!value.bodyType || typeof value.bodyType === 'object' && !Object.keys(value.bodyType).length)) return Promise.reject(t('Base.columns.448718-10'))
  return Promise.resolve()
}

/** 兼容旧类型字段的提交格式，空对象、精度 0 和布尔映射沿原结构传递。 */
export function handleTypeValue(type: string, value: MetadataValueType | MetadataItem[] | string | number | boolean = {}) {
  switch (type) {
    case 'array': return { elementType: !Array.isArray(value) && typeof value === 'object' && value.type === 'array' ? { ...value, elementType: { type: 'object', properties: [] } } : value }
    case 'object': return { properties: Array.isArray(value) ? value.map(item => omit(item, ['config', 'action', '_sortIndex'])) : [] }
    case 'int': case 'long': return { unit: value }
    case 'file': return { bodyType: value }
    case 'date': return { format: value }
    case 'string': case 'password': return { expands: { maxLength: JSON.stringify(value) === '{}' ? undefined : value } }
    default: return value
  }
}
/** 新类型草稿使用既有默认值，不更改已存在定义。 */
export function typeSelectChange(type: string): MetadataValueType {
  switch (type) {
    case 'array': return { elementType: {} }
    case 'object': return { properties: [] }
    case 'enum': return { elements: [] }
    case 'float': case 'double': return { scale: 2, unit: undefined }
    case 'int': case 'long': return { unit: undefined }
    case 'file': return { bodyType: undefined }
    case 'date': return { format: undefined }
    case 'string': case 'password': return { expands: { maxLength: undefined } }
    case 'boolean': return { trueText: i18n.global.t('Base.columns.448718-11'), trueValue: 'true', falseText: i18n.global.t('Base.columns.448718-12'), falseValue: 'false' }
    default: return {}
  }
}

/** 列配置随语言变化重新生成，标识唯一性始终检查完整草稿。旧参数保持调用兼容。 */
export function useColumns(dataSource: Ref<MetadataItem[]>, kind?: MetadataType, _target?: 'device' | 'product', _noEdit?: Ref, _productNoEdit?: Ref) {
  const idCounts = computed(() => {
    const counts = new Map<string, number>()
    dataSource.value.forEach(item => { if (item.id) counts.set(item.id, (counts.get(item.id) || 0) + 1) })
    return counts
  })
  const columns = computed<MetadataColumn[]>(() => {
    const t = i18n.global.t, isZh = i18n.global.locale.value === 'zh'
    const base: MetadataColumn[] = [
      { title: t('Base.columns.448718-14'), dataIndex: 'id', filter: true, form: { required: true, rules: [
        { required: true, message: t('Base.Base.640395-9') },
        { asyncValidator: (_rule, value: string) => value && (idCounts.value.get(value) || 0) > 1 ? Promise.reject(t('Base.columns.448718-15')) : Promise.resolve() },
        { max: 64, message: t('Base.columns.448718-16') }, { pattern: /^[a-zA-Z0-9_]+$/, message: t('Base.columns.448718-17') },
      ] } },
      { title: t('Base.columns.448718-18'), dataIndex: 'name', filter: true, form: { required: true, rules: [
        { required: true, message: t('Base.columns.448718-19') }, { max: 64, message: t('Base.columns.448718-16') },
      ] } },
    ]
    const valueRules: RuleItem[] = [{ asyncValidator: (_rule, value: MetadataValueType) => !value?.type ? Promise.reject(t('Base.columns.448718-21')) : validatorConfig(value) }]
    const valueType = (width: number, minWidth: number, key = 'Base.columns.448718-20'): MetadataColumn => ({ title: t(key), dataIndex: 'valueType', width, minWidth, form: { required: true, rules: valueRules } })
    const other = (width: number, minWidth: number): MetadataColumn => ({ title: t('Base.columns.448718-25'), dataIndex: 'other', width, minWidth })
    const description = (width: number, minWidth: number): MetadataColumn => ({ title: t('Base.columns.448718-29'), dataIndex: 'description', width, minWidth, form: { rules: [{ max: 20, message: t('Base.columns.448718-30') }] } })
    switch (kind) {
      case 'properties': return [...base, valueType(260, 180), { title: t('Base.columns.448718-22'), dataIndex: 'expands', helpKey: 'metadata.fields.expands', width: 220, minWidth: 150, form: { required: true, rules: [{ asyncValidator: (_rule, value: MetadataItem['expands']) => {
        if (!value?.source) return Promise.reject(t('Base.columns.448718-24'))
        if (value.source === 'device' && !value.type?.length) return Promise.reject(t('Base.columns.448718-23'))
        return Promise.resolve()
      } }] } }, other(isZh ? 110 : 170, 110)]
      case 'functions': return [...base,
        { title: t('Base.columns.448718-26'), dataIndex: 'async', width: 110, minWidth: 90 },
        { title: t('Base.columns.448718-27'), dataIndex: 'inputs', width: isZh ? 120 : 144, minWidth: isZh ? 110 : 144, },
        { title: t('Base.columns.448718-28'), dataIndex: 'output', width: 200, minWidth: 150, form: { rules: [{ asyncValidator: (_rule, value: MetadataValueType) => validatorConfig(value) }] } },
        other(isZh ? 120 : 160, isZh ? 110 : 124), description(220, 110)]
      case 'events': return [...base, { title: t('Base.columns.448718-31'), dataIndex: 'expands', width: 150, minWidth: 110 }, valueType(isZh ? 120 : 144, isZh ? 110 : 144, 'Base.columns.448718-28'), other(isZh ? 120 : 160, isZh ? 110 : 124), description(220, 120)]
      case 'tags': return [...base, valueType(240, 180), other(isZh ? 110 : 160, isZh ? 110 : 124), description(250, 140)]
      default: return []
    }
  })
  return { columns }
}

const typeKeys = { int: 33, long: 34, float: 35, double: 36, string: 37, boolean: 38, date: 39, enum: 40, array: 41, object: 42, file: 43, password: 44, geoPoint: 45 }
// 旧对象索引入口通过 getter 读取当前语言，不在模块加载时固定文案。
export const TypeStringMap: Record<string, string> = Object.fromEntries(Object.entries(typeKeys).map(([type, key]) => [type, `${type === 'string' ? 'text' : type}(${i18n.global.t(`Base.columns.448718-${key}`)})`]))
for (const [type, key] of Object.entries(typeKeys)) Object.defineProperty(TypeStringMap, type, { enumerable: true, get: () => `${type === 'string' ? 'text' : type}(${i18n.global.t(`Base.columns.448718-${key}`)})` })
