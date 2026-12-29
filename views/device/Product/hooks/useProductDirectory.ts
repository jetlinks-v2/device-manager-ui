import type { ProductListQuery } from '../services/productListRequest'
import { onActivated, onDeactivated, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { queryDetailList, queryNoPagingPost } from '../../../../api/product'
import type { ProductItem } from '../typings'

export type ProductDirectoryItem = Partial<ProductItem> & {
  id: string
  deviceCount: number
  informationLoading?: boolean
  informationError?: boolean
}
export const productDirectoryPageSize = 24

/** 详情批次已有设备数，基础字段仅按本批 ID 补查一次，不逐产品查询。 */
export function useProductDirectory(params: () => ProductListQuery) {
  const items = shallowRef<ProductDirectoryItem[]>([])
  const loading = ref(false),
    error = ref(false),
    more = ref(true),
    total = ref<number>()
  let page = 0,
    generation = 0,
    active = true,
    dirty = false,
    resumePage = false
  let controller = new AbortController()

  async function enrich(ids: string[], identity: number, signal: AbortSignal) {
    try {
      const response = await queryNoPagingPost(
        {
          includes: ['id', 'manufacturer', 'model', 'photoUrl', 'i18nMessages'],
          terms: [{ column: 'id', termType: 'in', value: ids }],
        },
        { signal }
      )
      if (identity !== generation) return
      if (response.status !== 200) throw new Error('Product information unavailable')
      const records = new Map<string, Partial<ProductItem>>(
        (response.result || []).map((p: ProductItem) => [p.id, p])
      )
      items.value = items.value.map((p) =>
        !ids.includes(p.id)
          ? p
          : { ...p, ...records.get(p.id), informationLoading: false, informationError: !records.has(p.id) }
      )
    } catch {
      if (identity === generation)
        items.value = items.value.map((p) =>
          ids.includes(p.id) ? { ...p, informationLoading: false, informationError: true } : p
        )
    }
  }
  async function loadMore() {
    if (!active || loading.value || !more.value) return
    const identity = generation,
      signal = controller.signal
    loading.value = true
    error.value = false
    try {
      const response = await queryDetailList(
        {
          ...params(),
          pageIndex: page,
          pageSize: productDirectoryPageSize,
          sorts: [
            { name: 'createTime', order: 'desc' },
            { name: 'id', order: 'desc' },
          ],
        },
        { signal }
      )
      if (identity !== generation) return
      if (response.status !== 200) throw new Error('Product directory unavailable')
      const batch: ProductDirectoryItem[] = (response.result?.data || []).map((p: ProductDirectoryItem) => ({
        ...p,
        informationLoading: true,
      }))
      const accepted = page === 0 ? [] : items.value
      const seen = new Set(accepted.map((p) => p.id))
      items.value = [...accepted, ...batch.filter((p) => !seen.has(p.id))]
      total.value = response.result?.total
      page++
      more.value =
        batch.length === productDirectoryPageSize &&
        (total.value == null || page * productDirectoryPageSize < total.value)
      if (batch.length)
        void enrich(
          batch.map((p) => p.id),
          identity,
          signal
        )
    } catch {
      if (identity === generation) error.value = true
    } finally {
      if (identity === generation) loading.value = false
    }
  }
  function reload() {
    generation++
    controller.abort()
    controller = new AbortController()
    page = 0
    more.value = true
    error.value = false
    loading.value = false
    dirty = !active
    void loadMore()
  }
  watch(() => JSON.stringify(params()), reload, { immediate: true })
  onDeactivated(() => {
    active = false
    resumePage = loading.value
    dirty = resumePage || items.value.some((p) => p.informationLoading)
    generation++
    controller.abort()
    loading.value = false
  })
  onActivated(() => {
    active = true
    // 空闲页同样在停用时取消了 controller，恢复后继续分页必须使用有效 signal。
    if (controller.signal.aborted) controller = new AbortController()
    if (!dirty) return
    dirty = false
    const pending = items.value.filter(p => p.informationLoading).map(p => p.id)
    if (pending.length) void enrich(pending, generation, controller.signal)
    if (resumePage || page === 0) void loadMore()
    resumePage = false
  })
  onScopeDispose(() => {
    generation++
    controller.abort()
  })
  return { items, loading, error, more, total, loadMore, reload }
}
