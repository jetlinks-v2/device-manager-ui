import { onDeactivated, onScopeDispose, watch } from 'vue'
import { detail as queryProductDetail } from '../../../../../api/product'

export interface ImportProduct { id: string; accessProvider?: string; accessId?: string }
interface InitialProductOptions {
  initialId: () => string
  canSelect: () => boolean
  select: (product?: ImportProduct) => void
  canAdvance: (id: string) => boolean
  advance: () => void
}

/**
 * 只持有本次引导的代次和停顿，选中行与步骤由向导写入。打开或初始 ID 变化后延时查详情。
 * 手选、手动导航和关闭由向导调用 cancel，停用与销毁在这里取消；恢复不重放已消费的引导。
 */
export function useInitialDeviceImportProduct(options: InitialProductOptions) {
  let generation = 0
  let pending: { timer: ReturnType<typeof setTimeout>; resolve: () => void } | undefined

  // 两次停顿串行，同一时刻至多一个等待者。取消也要唤醒它，让旧任务完成代次检查并退出。
  function cancel() {
    generation++
    if (!pending) return
    clearTimeout(pending.timer)
    pending.resolve()
    pending = undefined
  }

  function pause(duration: number) {
    return new Promise<void>(resolve => {
      const timer = setTimeout(() => {
        pending = undefined
        resolve()
      }, duration)
      pending = { timer, resolve }
    })
  }

  watch(options.initialId, async id => {
    cancel()
    if (!options.canSelect()) return
    // 只撤回上一次引导拥有的选择，避免等待 B 或 B 加载失败时仍能提交 A。
    options.select(undefined)
    if (!id) return
    const version = generation
    const current = () => version === generation && options.initialId() === id && options.canSelect()
    await pause(250)
    if (!current()) return
    const response = await queryProductDetail(id).catch(() => undefined)
    if (!current() || response?.success === false || response?.result?.id !== id) return
    options.select(response.result)
    if (!current() || !options.canAdvance(id)) return
    await pause(450)
    if (current() && options.canAdvance(id)) options.advance()
  }, { immediate: true, flush: 'sync' })

  onDeactivated(cancel)
  onScopeDispose(cancel)
  return cancel
}
