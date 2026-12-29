import { computed, ref, type SetupContext } from 'vue'
import { useI18n } from 'vue-i18n'

export interface RelationshipTreeInput extends Record<string, unknown> { children?: RelationshipTreeInput[] }
interface RelationshipTreeNode { key: string; title: string; isBind: boolean; children?: RelationshipTreeNode[]; originData: RelationshipTreeInput; level: number }
export interface DeviceRelationshipTreeProps {
  data: RelationshipTreeInput[]
  loading?: boolean
  keyField?: string
  nameField?: string
  showViewToggle?: boolean
  defaultView?: 'tree' | 'flat'
  bindOrgList?: { id: string }[]
}
export type DeviceRelationshipTreeEvents = { viewChange: [view: 'tree' | 'flat'] }

/** 树与平铺列表共享同一来源，仅维护本地展开和视图状态，不读取业务接口。 */
export function useDeviceRelationshipTree(props: Readonly<DeviceRelationshipTreeProps>, emit: SetupContext<DeviceRelationshipTreeEvents>['emit']) {
  const { t } = useI18n(), currentView = ref<'tree' | 'flat'>(props.defaultView || 'tree')
  const expandedKeys = ref<(string | number)[]>([]), expandAll = ref(false)
  const treeData = computed(() => props.data || [])
  const treeNodeData = computed(() => {
    const keyField = props.keyField || 'id', nameField = props.nameField || 'name'
    function convert(nodes: RelationshipTreeInput[], level = 0): RelationshipTreeNode[] {
      return nodes.map(item => ({ key: String(item[keyField] ?? ''), title: String(item[nameField] ?? ''),
        isBind: props.bindOrgList?.some(org => org.id === String(item[keyField])) || false,
        children: item.children?.length ? convert(item.children, level + 1) : undefined, originData: item, level }))
    }
    return convert(treeData.value)
  })
  const flatData = computed(() => {
    const rows: RelationshipTreeNode[] = []
    function flatten(nodes: RelationshipTreeNode[], parentName = '') {
      for (const node of nodes) {
        const title = parentName ? `${parentName} / ${node.title}` : node.title
        rows.push({ ...node, title })
        if (node.children) flatten(node.children, title)
      }
    }
    flatten(treeNodeData.value)
    return rows
  })
  function handleExpand(keys: (string | number)[]) { expandedKeys.value = keys }
  function handleExpandAll() {
    expandAll.value = !expandAll.value
    const keys: string[] = []
    function collect(nodes: RelationshipTreeNode[]) { for (const node of nodes) if (node.children?.length) { keys.push(node.key); collect(node.children) } }
    if (expandAll.value) collect(treeNodeData.value)
    expandedKeys.value = keys
  }
  function handleViewChange() { emit('viewChange', currentView.value) }
  return { t, currentView, expandedKeys, expandAll, treeData, treeNodeData, flatData, handleExpand, handleExpandAll, handleViewChange }
}
