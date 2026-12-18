import { onScopeDispose, ref, watch } from 'vue'
import { syncProductCache, getProductCount } from '../../../../api/product'
import { onlyMessage } from '@jetlinks-web/utils'

export interface ProductCacheSyncProps { visible?: boolean; params?: Record<string, unknown> }
export type ProductCacheSyncEmit = {
  (event: 'close'): void
  (event: 'success'): void
  (event: 'update:visible', visible: boolean): void
}

/** 缓存同步订阅属于当前弹窗，结束、关闭和卸载都会取消，连续点击复用同一次任务。 */
export function useProductCacheSync(props: ProductCacheSyncProps, emit: ProductCacheSyncEmit) {
  const syncCacheVisible = ref(true), syncProgressVisible = ref(false), syncProgress = ref(0)
  const syncCompleted = ref(false), syncProgressText = ref('正在同步缓存...')
  let subscription: { unsubscribe: () => void } | undefined
  let version = 0, syncing = false
  watch(() => props.visible, value => { syncCacheVisible.value = !!value })
  watch(syncCacheVisible, value => emit('update:visible', value))
  function fail(current: number) {
    if (current !== version) return
    syncing = false
    subscription?.unsubscribe()
    subscription = undefined
    onlyMessage('同步缓存失败', 'error')
    syncProgressVisible.value = false
    emit('close')
  }
  async function handleSyncCache() {
    if (syncing) return
    syncing = true
    const current = ++version
    syncCacheVisible.value = false
    syncProgressVisible.value = true
    syncProgress.value = 0
    syncCompleted.value = false
    syncProgressText.value = '正在同步缓存...'
    let count = 0, completed = 0
    try {
      const response = await getProductCount(props.params || {})
      if (current !== version) return
      count = Number(response.result || 0)
      subscription = syncProductCache().subscribe({
        next: (data: unknown) => {
          if (current !== version) return
          const results = data && typeof data === 'object' && 'result' in data && Array.isArray(data.result) ? data.result : []
          for (const item of results) {
            if (!item || typeof item !== 'object') continue
            completed += item.success && typeof item.total === 'number' ? item.total : 1
          }
          syncProgress.value = count > 0 ? Math.min(100, Math.round(completed / count * 100)) : 0
        },
        error: () => fail(current),
        complete: () => {
          if (current !== version) return
          syncing = false
          syncCompleted.value = true
          syncProgress.value = 100
          syncProgressText.value = '同步完成'
          onlyMessage('缓存同步完成', 'success')
          emit('success')
        },
      })
    } catch { fail(current) }
  }
  function handleSyncProgressClose() {
    version++
    subscription?.unsubscribe()
    subscription = undefined
    syncing = false
    syncProgressVisible.value = false
    syncProgress.value = 0
    syncCompleted.value = false
    syncProgressText.value = '正在同步缓存...'
    emit('close')
  }
  onScopeDispose(() => { version++; subscription?.unsubscribe() })
  return { syncCacheVisible, syncProgressVisible, syncProgress, syncCompleted, syncProgressText, handleSyncCache, handleSyncProgressClose }
}
