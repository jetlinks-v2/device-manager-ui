import { onScopeDispose, watch } from 'vue'
import { detail as queryProductDetail } from '../../../../../api/product'
type DeviceImportProduct = { id?: string; accessProvider?: string; accessId?: string }

/** 恢复引导产品并保留原可见停顿；销毁时取消等待任务，旧请求不得推进新向导。 */
export function useInitialDeviceImportProduct(initialProductId: () => string, selectProduct: (product: DeviceImportProduct) => void, advance?: () => void) {
  let requestVersion = 0, disposed = false
  const timers = new Map<ReturnType<typeof setTimeout>, () => void>()
  const pause = (duration: number) => new Promise<void>(resolve => {
    const timer = setTimeout(() => { timers.delete(timer); resolve() }, duration)
    timers.set(timer, resolve)
  })
  const current = (version: number, id: string) => !disposed && version === requestVersion && id === initialProductId()
  async function load(productId: string) {
    const version = ++requestVersion
    if (!productId) return
    await pause(250)
    if (!current(version, productId)) return
    const response = await queryProductDetail(productId).catch(() => undefined)
    if (!current(version, productId) || !response?.result?.id) return
    selectProduct(response.result)
    if (advance) { await pause(450); if (current(version, productId)) advance() }
  }
  watch(initialProductId, id => { void load(id) }, { immediate: true })
  onScopeDispose(() => { disposed = true; requestVersion++; for (const [timer, resolve] of timers) { clearTimeout(timer); resolve() }; timers.clear() })
}
