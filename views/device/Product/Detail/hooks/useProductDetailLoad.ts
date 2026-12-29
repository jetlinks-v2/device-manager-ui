import { computed, onActivated, onDeactivated, onScopeDispose, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import type { DetailWorkspaceStatus } from '@jetlinks-web-core/components'
import { useProductStore, type ProductDetailLoadResult } from '../../../../../store/product'

/** 详情读取区分加载、就绪、不存在与失败；关联设备数读取失败不隐藏已经取得的产品。 */
export function useProductDetailLoad(accepted: () => void) {
  const route = useRoute(), store = useProductStore()
  const status = ref<DetailWorkspaceStatus>('loading')
  const failed = computed(() => status.value === 'error' || status.value === 'not-found')
  let version = 0, disposed = false, active = true, loadedId = ''

  async function load() {
    if (!active) return
    const current = ++version, id = String(route.params.id || '')
    if (!id) {
      store.reSet()
      loadedId = ''
      status.value = 'not-found'
      return
    }
    status.value = 'loading'
    store.reSet()
    let result: ProductDetailLoadResult | undefined
    try {
      result = await store.refresh(id)
    } catch {
      /* 下方根据实体是否已取得区分详情失败与附属统计失败。 */
    }
    if (disposed || !active || current !== version) return
    if (store.current.id === id) {
      loadedId = id
      status.value = 'ready'
      accepted()
      return
    }
    loadedId = ''
    status.value = result === 'not-found' ? 'not-found' : 'error'
  }

  watch(
    () => route.params.id,
    (nextId) => {
      if (!active) return
      if (nextId === undefined && loadedId) return
      void load()
    },
    { immediate: true }
  )

  onDeactivated(() => {
    active = false
    version++
  })

  onActivated(() => {
    if (active) return
    active = true
    const id = String(route.params.id || '')
    if (id && (id !== loadedId || store.current.id !== id || status.value !== 'ready')) {
      void load()
    }
  })

  function applyRefreshResult(result?: ProductDetailLoadResult, targetId?: string) {
    if (disposed || !active) return
    const id = String(route.params.id || '')
    if (targetId && targetId !== id) return
    if (result === 'not-found') {
      loadedId = ''
      status.value = 'not-found'
      return
    }
    if (result === 'found' && id && store.current.id === id) {
      loadedId = id
      status.value = 'ready'
    }
  }

  onScopeDispose(() => {
    disposed = true
    active = false
    version++
  })

  return { status, failed, load, applyRefreshResult }
}
