import { onActivated, onDeactivated, onScopeDispose, ref } from 'vue'

/** 单次查询会话。切换对象、关闭弹层和停用缓存页时使旧响应失效。 */
export function useDeviceRequestSession(errorMessage: () => string) {
  const loading = ref(false)
  const error = ref('')
  let generation = 0
  let controller: AbortController | undefined
  let disposed = false
  let active = true

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    loading.value = false
  }

  /** transport 支持 signal 时取消传输，否则仍通过代次阻止旧数据回写。 */
  async function run<T>(load: (signal: AbortSignal) => Promise<T>, accept: (value: T) => void) {
    if (disposed || !active) return
    invalidate()
    const currentGeneration = generation
    const current = (controller = new AbortController())
    loading.value = true
    error.value = ''
    try {
      const value = await load(current.signal)
      if (generation === currentGeneration && !current.signal.aborted) accept(value)
    } catch (reason) {
      if (generation === currentGeneration && !current.signal.aborted) {
        error.value = reason instanceof Error ? reason.message : errorMessage()
      }
    } finally {
      if (generation === currentGeneration) loading.value = false
    }
  }

  onActivated(() => {
    active = true
  })
  onDeactivated(() => {
    active = false
    invalidate()
  })
  onScopeDispose(() => {
    disposed = true
    invalidate()
  })
  return { loading, error, run, invalidate }
}
