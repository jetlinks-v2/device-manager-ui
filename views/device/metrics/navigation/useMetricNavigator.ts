import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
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
  const nodes = ref<MetricNavigationNode[]>([])
  const keyword = ref('')
  const hasMore = ref(true)
  const loading = ref(false)
  const listError = ref(false)
  const selectionError = ref(false)
  let listVersion = 0
  let selectionVersion = 0
  let retryId: string | undefined
  let pendingList: Promise<MetricNavigationPage> | undefined
  let nextPage = 0
  let searchedKeyword = ''
  let listRequest: AbortController | undefined
  let selectionRequest: AbortController | undefined
  const visibleNodes = computed(() => tree ? filterMetricTree(nodes.value, keyword.value) : nodes.value)
  type TreeNode = MetricNavigationNode & { key:string; children?:TreeNode[] }
  const treeNode = (node:MetricNavigationNode):TreeNode => ({...node,key:node.ownerId,children:node.children?.map(treeNode)})
  const treeNodes = computed(() => visibleNodes.value.map(treeNode))
  const error = computed(() => listError.value || selectionError.value)

  async function load() {
    if (loading.value || !hasMore.value) return
    const version = listVersion
    const controller = listRequest = new AbortController()
    loading.value = true
    listError.value = false
    try {
      pendingList = query(searchedKeyword, nextPage, undefined, controller.signal)
      const result = await pendingList
      if (version !== listVersion) return
      const known = new Set(nodes.value.map(node => node.ownerId))
      nodes.value = [...nodes.value, ...result.data.filter(node => {
        if (known.has(node.ownerId)) return false
        known.add(node.ownerId); return true
      })]
      nextPage++
      hasMore.value = !tree && !!result.hasMore
    } catch { if (version === listVersion) listError.value = true }
    finally { if (version === listVersion) loading.value = false }
  }
  function search() {
    listRequest?.abort()
    listVersion++
    nodes.value = []; nextPage = 0; searchedKeyword = keyword.value
    hasMore.value = true; loading.value = false
    return load()
  }
  async function validate(id = selectedId.value) {
    selectionRequest?.abort()
    const controller = selectionRequest = new AbortController()
    const version = ++selectionVersion
    selectionError.value = false
    if (!id) { emit(undefined, 'validation'); return }
    retryId = id
    try {
      const result = await (tree && loading.value && pendingList ? pendingList : query('', 0, id, controller.signal))
      if (version !== selectionVersion) return
      const node = findMetricNode(result.data, id)
      retryId = undefined
      emit(node && { ownerId: node.ownerId, label: node.label, targetType: node.targetType, targetId: node.targetId }, 'validation')
    } catch {
      if (version === selectionVersion) { selectionError.value = true; emit(undefined, 'validation') }
    }
  }
  function select(id: string) {
    const node = findMetricNode(nodes.value, id)
    if (!node) return false
    selectionVersion += 1
    selectionRequest?.abort()
    retryId = undefined
    selectionError.value = false
    emit({ ownerId: node.ownerId, label: node.label, targetType: node.targetType, targetId: node.targetId }, 'user')
    return true
  }
  function loadMore() { return tree || listError.value ? Promise.resolve() : load() }
  function submitSearch() { return tree ? Promise.resolve() : search() }
  async function retry() { await Promise.all([load(), validate(selectedId.value || retryId)]) }
  void search()
  watch(selectedId, id => { if (id || !selectionError.value) void validate(id) }, { immediate: true })
  onScopeDispose(() => { listVersion += 1; selectionVersion += 1; listRequest?.abort(); selectionRequest?.abort() })
  return { nodes, visibleNodes, treeNodes, keyword, hasMore, loading, error, listError, selectionError, search: submitSearch, loadMore, select, retry }
}
