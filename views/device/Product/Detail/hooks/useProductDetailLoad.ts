import { onScopeDispose, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useProductStore } from '../../../../../store/product'

/** 详情读取失败可重试；关联设备数读取失败不隐藏已经取得的产品。 */
export function useProductDetailLoad(accepted: () => void) {
  const route = useRoute(), store = useProductStore()
  const failed = ref(false)
  let version = 0, disposed = false
  async function load() {
    const current = ++version, id = String(route.params.id || '')
    failed.value = false
    store.reSet()
    try { if (id) await store.refresh(id) }
    catch { /* 下方根据实体是否已取得区分详情失败与附属统计失败。 */ }
    if (disposed || current !== version) return
    failed.value = !id || store.current.id !== id
    if (!failed.value) accepted()
  }
  watch(() => route.params.id, () => { void load() }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++ })
  return { failed, load }
}
