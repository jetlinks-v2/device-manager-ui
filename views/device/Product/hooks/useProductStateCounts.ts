import type { ProductListQuery } from '../services/productListRequest'
import { onActivated, onDeactivated, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { getProductCount } from '../../../../api/product'

/** 数量沿基础搜索范围统计，不随快捷状态或已加载批次缩小。 */
export function useProductStateCounts(params: () => ProductListQuery) {
  const counts = shallowRef<Partial<Record<string | number, number>>>({})
  const loading = ref(false)
  let generation = 0, active = true, dirty = false
  let controller = new AbortController()

  async function reload() {
    const identity = ++generation
    controller.abort()
    controller = new AbortController()
    dirty = !active
    if (!active) return
    loading.value = true
    const query = params(), signal = controller.signal
    const values = await Promise.all(['all', 1, 0].map(async state => {
      try {
        const response = await getProductCount({
          ...query,
          terms: state === 'all' ? query.terms : [...(query.terms || []), { column: 'state', termType: 'eq', value: state }],
        }, { signal })
        if (response.status === 200 && typeof response.result === 'number' && Number.isFinite(response.result) && response.result >= 0)
          return [state, response.result] as const
      } catch { /* 单项失败仍保留另一状态的真实数量。 */ }
      return [state, undefined] as const
    }))
    if (identity !== generation) return
    counts.value = Object.fromEntries(values)
    loading.value = false
  }
  watch(params, () => {
    counts.value = {}
    void reload()
  }, { immediate: true, deep: true })
  onDeactivated(() => {
    active = false
    dirty = loading.value
    generation++
    controller.abort()
    loading.value = false
  })
  onActivated(() => {
    active = true
    if (dirty) void reload()
  })
  onScopeDispose(() => {
    generation++
    controller.abort()
  })
  return { counts, loading, reload }
}
