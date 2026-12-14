import { onScopeDispose, ref } from 'vue'
import { objectCatalogApi, type ObjectCatalogEntry } from '@jetlinks-web-core/api/relation-objects'

/** 语义组按目录分页读取，不将代表性定义当成全部来源。 */
export function useCatalogFieldSources(column: string, entry: ObjectCatalogEntry, load = objectCatalogApi.query) {
  const grouped = column.startsWith('semantic.group.')
  const sources = ref<ObjectCatalogEntry[]>(grouped ? [] : [entry])
  const loading = ref(false)
  const error = ref(false)
  const hasMore = ref(grouped)
  const loaded = ref(!grouped)
  const controller = new AbortController()
  const pageSize = 20
  let pageIndex = 0
  onScopeDispose(() => controller.abort())
  async function loadMore() {
    if (loading.value || !hasMore.value) return
    loading.value = true; error.value = false
    try {
      const page = await load({ pageIndex, pageSize, sorts: [{ name: 'id', order: 'asc' }], terms: [
        { column: 'thingType', termType: 'eq', value: entry.thingType },
        { column: 'sourceKey', termType: 'notnull', value: 1 },
        { column: 'semanticKey', termType: 'eq', value: column.slice('semantic.group.'.length) },
      ] }, controller.signal)
      if (controller.signal.aborted) return
      sources.value.push(...page.data)
      pageIndex++
      hasMore.value = pageIndex * pageSize < page.total
      loaded.value = true
    } catch { if (!controller.signal.aborted) error.value = true }
    finally { if (!controller.signal.aborted) loading.value = false }
  }
  return { sources, loading, error, hasMore, loaded, loadMore }
}
