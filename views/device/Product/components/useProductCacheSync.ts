import { computed, onScopeDispose, ref } from 'vue'
import { cloneDeep } from 'lodash-es'
import { useAuthStore } from '@jetlinks-web-core/store'
import { syncProductCache, getProductCount } from '../../../../api/product'

export interface ProductCacheSyncProps { params?: Record<string, unknown> }
type ProductCacheSyncEmit = {
  (event: 'success'): void
  (event: 'incomplete'): void
}

/** 批量同步会将禁用的产品一并启用，必须同时具备编辑和启用权限。 */
export function canSyncProductCache(auth: ReturnType<typeof useAuthStore>) {
  return auth.hasPermission('device/Product:update') && auth.hasPermission('device/Product:action')
}

/** 确认时展示的查询范围与实际批量启用保持一致。 */
export function useProductCacheSync(props: ProductCacheSyncProps, emit: ProductCacheSyncEmit) {
  const auth = useAuthStore()
  const canSync = computed(() => canSyncProductCache(auth))
  const params = cloneDeep(props.params || {})
  const phase = ref<'counting' | 'ready' | 'countError' | 'running' | 'success' | 'failed' | 'incomplete'>('counting')
  const total = ref(0)
  const succeeded = ref(0)
  const failed = ref(0)
  const running = computed(() => phase.value === 'running')
  const finished = computed(() => ['success', 'failed', 'incomplete'].includes(phase.value))
  const progress = computed(() => phase.value === 'success' ? 100 :
    total.value ? Math.min(99, Math.floor(succeeded.value / total.value * 100)) : 0)
  const controller = new AbortController()
  let subscription: { unsubscribe(): void } | undefined

  async function loadCount() {
    phase.value = 'counting'
    try {
      const response = await getProductCount(params, { signal: controller.signal })
      if (controller.signal.aborted) return
      if (response.status !== 200 || !Number.isSafeInteger(response.result) || response.result < 0) {
        phase.value = 'countError'
        return
      }
      total.value = response.result
      phase.value = 'ready'
    } catch {
      if (!controller.signal.aborted) phase.value = 'countError'
    }
  }

  function finish(interrupted: boolean) {
    if (!running.value || controller.signal.aborted) return
    if (interrupted || succeeded.value + failed.value !== total.value) phase.value = 'incomplete'
    else phase.value = failed.value ? 'failed' : 'success'
    // 部分成功或请求中断也可能改变产品状态，刷新列表但不触发成功事件。
    if (phase.value === 'success') emit('success')
    else emit('incomplete')
  }

  function handleSyncCache() {
    if (phase.value !== 'ready' || !total.value || controller.signal.aborted || !canSyncProductCache(auth)) return
    phase.value = 'running'
    let invalid = false
    try {
      subscription = syncProductCache(params).subscribe({
        next(data) {
          if (!running.value || controller.signal.aborted) return
          if (!data || typeof data !== 'object' || ('status' in data && data.status !== 200) ||
              ('result' in data && data.success === false)) {
            invalid = true
            return
          }
          const result = 'result' in data ? data.result : data
          const items = Array.isArray(result) ? result : [result]
          for (const item of items) {
            if (item?.success === false) failed.value++
            else if (item?.success === true && Number.isSafeInteger(item.total) && item.total > 0) succeeded.value += item.total
            else invalid = true
          }
        },
        error: () => finish(true),
        complete: () => finish(invalid),
      })
    } catch {
      finish(true)
    }
  }

  void loadCount()
  onScopeDispose(() => {
    controller.abort()
    subscription?.unsubscribe()
  })
  return { canSync, phase, total, succeeded, failed, running, finished, progress, loadCount, handleSyncCache }
}
