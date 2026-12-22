import { computed, inject, onScopeDispose, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getOperator } from '../../../api/product'
import { useTableWrapper } from '../../Metadata/context'
import { FULL_SCREEN } from '../../Metadata/consts'
import { treeFilter } from '../utils'
import type { OperatorItem } from './typings'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'

interface RuleOperatorNode extends OperatorItem { key: string; children?: RuleOperatorNode[] }
/** 为 Ant Tree 提供稳定 key，后端未给 key 时沿用已有 id。 */
function toRuleOperatorNode(node: OperatorItem): RuleOperatorNode {
  return { ...node, key: node.key || node.id, children: node.children?.map(toRuleOperatorNode) }
}

/** 运算符过滤不修改后端字典，父级匹配时保留其完整子树。 */
export function localizedOperators(nodes: OperatorItem[], keys: string[], locale: string): OperatorItem[] {
  const localize = (node: OperatorItem): OperatorItem => ({ ...node,
    name: node.i18nMessages?.name?.[locale] || node.name,
    description: node.i18nMessages?.description?.[locale] || node.description,
    children: node.children?.map(localize),
  })
  return nodes.flatMap(source => {
    const node = localize(source)
    if (keys.includes(node.id)) return [node]
    const children = source.children ? localizedOperators(source.children, keys, locale) : []
    return children.length ? [{ ...node, children }] : []
  })
}

/** 公共字典只读取一次，属性、标签和语言变化直接派生当前运算符树。 */
export function useRuleOperators(props: { id?: string; propertiesOptions?: MetadataItem[] }, emit: (event: 'addOperatorValue', value: string) => void) {
  const { t, locale } = useI18n(), tagMetadata = inject<Ref<MetadataItem[]>>('_tagsDataSource', ref([]))
  const tableWrapper = useTableWrapper(), fullScreen = inject<Ref<boolean>>(FULL_SCREEN, ref(false))
  const item = ref<OperatorItem>(), raw = ref<OperatorItem[]>([]), searchValue = ref(''), loading = ref(false), error = ref('')
  const expandedKeys = ref<Array<string | number>>([])
  let disposed = false
  const describe = (field: MetadataItem, access: string) => `### ${field.name}\n ${t('Operator.index.745665-16')}: ${field.id}\n ${t('Operator.index.745665-17')}: ${field.valueType?.type}\n ${access}`
  const dataRef = computed<RuleOperatorNode[]>(() => [
    { id: 'property', name: t('Operator.index.745665-8'), code: '', children: (props.propertiesOptions || []).filter(field => field.id !== props.id).map(field => ({
      id: `property${field.id}`, code: field.id || '', name: field.name || field.id || '', isLeaf: true, type: 'property',
      description: describe(field, `${t('Operator.index.745665-18')}: ${t(field.expands?.type?.length === 1 && field.expands.type[0] === 'read' ? 'Operator.index.745665-9' : 'Operator.index.745665-10')}`),
    })) },
    { id: 'tags', name: t('Operator.index.745665-15'), code: '', children: tagMetadata.value.map(field => ({ id: `tags${field.id}`, code: field.id || '', name: field.name || field.id || '', isLeaf: true, type: 'tags', description: describe(field, `${t('Operator.index.745665-19')}: `) })) },
    ...localizedOperators(raw.value, ['in-function'], locale.value),
  ].map(toRuleOperatorNode))
  const data = computed(() => searchValue.value ? treeFilter(dataRef.value, searchValue.value, 'name') : dataRef.value)
  const search = (value: string) => {
    searchValue.value = value
    const keys: string[] = []
    const collect = (nodes: OperatorItem[]) => nodes.forEach(node => { keys.push(node.id); if (node.children) collect(node.children) })
    if (value) collect(data.value)
    expandedKeys.value = keys
  }
  const selectTree = (_keys: unknown[], info: { node: { key: string | number } }) => {
    const find = (nodes: OperatorItem[]): OperatorItem | undefined => {
      for (const node of nodes) { if (node.id === String(info.node.key)) return node; const child = node.children && find(node.children); if (child) return child }
    }
    item.value = find(dataRef.value)
  }
  const load = async () => {
    loading.value = true; error.value = ''
    try { const response = await getOperator(); if (!disposed && response.status === 200) raw.value = response.result }
    catch (reason) { if (!disposed) error.value = reason instanceof Error ? reason.message : t('ThingModelEditor.saveFailed') }
    finally { if (!disposed) loading.value = false }
  }
  void load()
  onScopeDispose(() => { disposed = true })
  return { $t: t, item, data, expandedKeys, search, selectTree, loading, error,
    recentTagsClick: (node: OperatorItem) => emit('addOperatorValue', `tag("${node.code}")`),
    recentClick: (node: OperatorItem) => emit('addOperatorValue', `$recent("${node.code}")`),
    lastClick: (node: OperatorItem) => emit('addOperatorValue', `$lastState("${node.code}")`),
    addClick: (node: OperatorItem) => emit('addOperatorValue', node.code),
    getPopupContainer: (node: HTMLElement) => fullScreen.value ? tableWrapper.value || node : node.ownerDocument.body }
}
