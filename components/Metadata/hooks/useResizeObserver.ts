import { onActivated, onDeactivated, onMounted, onScopeDispose, watch, type Ref } from 'vue'
import ResizeObserver from 'resize-observer-polyfill'
import { debounce } from 'lodash-es'

/** 兼容旧表格尺寸回调，停用和销毁时清理观察器及防抖任务。 */
export function useResizeObserver(target: Ref<HTMLElement | undefined>, callback: (rect: DOMRectReadOnly) => void) {
  let observer: ResizeObserver | undefined, active = true
  const update = debounce((entries: ResizeObserverEntry[]) => {
    const entry = entries.at(-1)
    if (active && entry) callback(entry.contentRect)
  }, 100)
  const observe = () => {
    observer?.disconnect()
    update.cancel()
    if (active && target.value) {
      observer ||= new ResizeObserver(update)
      observer.observe(target.value)
    }
  }
  onMounted(observe)
  watch(target, observe)
  onActivated(() => { active = true; observe() })
  onDeactivated(() => { active = false; observer?.disconnect(); update.cancel() })
  onScopeDispose(() => { active = false; observer?.disconnect(); update.cancel() })
}
