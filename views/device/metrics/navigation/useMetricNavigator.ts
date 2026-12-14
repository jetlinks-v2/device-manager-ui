import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { from, map } from 'rxjs'
import { useStreamList } from '@jetlinks-web-core/hooks/useStreamList'
import { getRequestHeaders } from '@jetlinks-web-core/utils/request-context'
import type { MetricObjectSelection, MetricSelectionOrigin } from '@rule-engine-manager-ui/metric'

export type MetricNavigationNode = MetricObjectSelection & {
  children?: MetricNavigationNode[]
  productName?: string
  photoUrl?: string
  state?: string | { value: string; text?: string }
}
export type MetricNavigationPage = { data: MetricNavigationNode[]; hasMore?: boolean; total?: number }
export type MetricNavigationQuery = (keyword: string, pageIndex: number, exactId?: string, signal?: AbortSignal) => Promise<MetricNavigationPage>

export function findMetricNode(nodes: MetricNavigationNode[], id: string): MetricNavigationNode | undefined {
  for (const node of nodes) {
    if (node.ownerId === id) return node
    const child = node.children && findMetricNode(node.children, id)
    if (child) return child
  }
}

export function filterMetricTree(nodes: MetricNavigationNode[], keyword: string): MetricNavigationNode[] {
  const text = keyword.trim().toLocaleLowerCase()
  if (!text) return nodes
  return nodes.flatMap(node => {
    if (node.label.toLocaleLowerCase().includes(text)) return [node]
    const children = node.children && filterMetricTree(node.children, text)
    return children?.length ? [{ ...node, children }] : []
  })
}

/** 触底按批追加与已选 ID 授权分别隔离，搜索或卸载终止旧请求。 */
export function useMetricNavigator(query: MetricNavigationQuery, selectedId: Ref<string | undefined>, emit: (selection?: MetricObjectSelection, origin?: MetricSelectionOrigin) => void, tree = false) {
  const keyword = ref('')
  const selectionError = ref(false)
  let selectionVersion = 0
  let retryId: string | undefined
  let pendingList: Promise<MetricNavigationPage> | undefined
  const entryId = selectedId.value
  const entryObject = shallowRef<MetricNavigationNode>()
  let selectionRequest: AbortController | undefined
  const context = () => JSON.stringify(getRequestHeaders())
  const list = useStreamList<MetricNavigationNode, string, number>({
    query: '', key: node => node.ownerId, context,
    load(keyword, cursor, signal) {
      const page = cursor ?? 0
      pendingList = query(keyword, page, undefined, signal)
      return from(pendingList).pipe(map(result => ({ items: result.data, hasMore: !tree && !!result.hasMore, cursor: page + 1 })))
    },
  })
  const { items: nodes, hasMore, loading } = list
  const listError = computed(() => list.error.value !== undefined)
  const visibleNodes = computed(() => {
    if (tree) return filterMetricTree(nodes.value, keyword.value)
    if (!entryObject.value || list.query.value.trim()) return nodes.value
    const first = nodes.value.find(node => node.ownerId === entryObject.value?.ownerId) || entryObject.value
    return [first, ...nodes.value.filter(node => node.ownerId !== first.ownerId)]
  })
  type TreeNode = MetricNavigationNode & { key:string; children?:TreeNode[] }
  const treeNode = (node:MetricNavigationNode):TreeNode => ({...node,key:node.ownerId,children:node.children?.map(treeNode)})
  const treeNodes = computed(() => visibleNodes.value.map(treeNode))
  const error = computed(() => listError.value || selectionError.value)

  function search() { return list.refresh(keyword.value) }
  async function validate(id = selectedId.value) {
    selectionRequest?.abort()
    const controller = selectionRequest = new AbortController()
    const version = ++selectionVersion
    selectionError.value = false
    if (id === entryId) entryObject.value = undefined
    if (!id) { emit(undefined, 'validation'); return }
    retryId = id
    try {
      const result = await (tree && loading.value && pendingList ? pendingList : query('', 0, id, controller.signal))
      if (version !== selectionVersion) return
      const node = findMetricNode(result.data, id)
      if (!tree && id === entryId) entryObject.value = node
      retryId = undefined
      emit(node && { ownerId: node.ownerId, label: node.label, targetType: node.targetType, targetId: node.targetId }, 'validation')
    } catch {
      if (version === selectionVersion) { selectionError.value = true; emit(undefined, 'validation') }
    }
  }
  function select(id: string) {
    const node = findMetricNode(visibleNodes.value, id)
    if (!node) return false
    selectionVersion += 1
    selectionRequest?.abort()
    retryId = undefined
    selectionError.value = false
    emit({ ownerId: node.ownerId, label: node.label, targetType: node.targetType, targetId: node.targetId }, 'user')
    return true
  }
  function loadMore() { return tree || listError.value ? Promise.resolve() : list.loadMore() }
  function submitSearch() { return tree ? Promise.resolve() : search() }
  async function retry() { await Promise.all([list.loadMore(), validate(selectedId.value || retryId)]) }
  void search()
  watch(selectedId, id => { if (id || !selectionError.value) void validate(id) }, { immediate: true })
  watch(context, () => { entryObject.value = undefined; void validate(selectedId.value || retryId) }, { flush: 'sync' })
  onScopeDispose(() => { selectionVersion += 1; selectionRequest?.abort() })
  return { nodes, visibleNodes, treeNodes, keyword, hasMore, loading, error, listError, selectionError, search: submitSearch, loadMore, select, retry }
}
