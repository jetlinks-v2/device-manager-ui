import { onBeforeUnmount, shallowReactive, watch, type Directive, type Ref } from 'vue'

/** Keep drag targets in the document, mounting controls only near the viewport. */
export function useModelRowViewport(enabled: Readonly<Ref<boolean>>, scope: () => string) {
  const visible = shallowReactive(new Set<string>())
  const elements = new Map<string, HTMLElement>()
  let intersection: IntersectionObserver | undefined
  let resize: ResizeObserver | undefined

  function observe(element: HTMLElement, key: string) {
    elements.set(key, element)
    const view = element.ownerDocument.defaultView
    if (!view?.IntersectionObserver) {
      visible.add(key)
      return
    }
    intersection ??= new view.IntersectionObserver(entries => {
      for (const entry of entries) {
        const key = (entry.target as HTMLElement).dataset.viewportKey!
        if (entry.isIntersecting) visible.add(key)
        else visible.delete(key)
      }
    }, { rootMargin: '480px 0px' })
    if (view.ResizeObserver) resize ??= new view.ResizeObserver(entries => {
      for (const { target } of entries) {
        const element = target as HTMLElement
        // Hidden groups report zero; retain their previous height and draft.
        if (!element.firstElementChild || element.firstElementChild.classList?.contains('is-active') || !element.getClientRects().length) continue
        element.style.setProperty('--model-row-height', `${element.getBoundingClientRect().height}px`)
      }
    })
    element.dataset.viewportKey = key
    intersection.observe(element)
    resize?.observe(element)
  }
  function forget(element: HTMLElement, key: string) {
    intersection?.unobserve(element)
    resize?.unobserve(element)
    elements.delete(key)
    visible.delete(key)
  }
  const rowViewport: Directive<HTMLElement, string> = {
    mounted: (element, binding) => observe(element, binding.value),
    updated(element, binding) {
      if (binding.value === binding.oldValue) return
      forget(element, binding.oldValue!)
      observe(element, binding.value)
    },
    beforeUnmount: (element, binding) => forget(element, binding.value),
  }
  watch(scope, () => visible.clear())
  onBeforeUnmount(() => {
    intersection?.disconnect()
    resize?.disconnect()
    elements.clear()
  })
  function resetHeights() {
    for (const element of elements.values()) element.style.removeProperty('--model-row-height')
  }
  return { rowViewport, resetHeights, isVisible: (key: string) => !enabled.value || visible.has(key) }
}
